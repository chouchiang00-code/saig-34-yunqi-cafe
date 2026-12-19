import {DatabaseSync} from 'node:sqlite'
import {existsSync,mkdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {create,transaction} from './store.mjs'
import {audit,validPeriod} from './schedule.mjs'
import {record,phase,measure} from './clock.mjs'
import {logActions} from './log-actions.mjs'

const isAction=type=>typeof type==='string'&&Object.hasOwn(logActions,type)
const isEmployee=id=>typeof id==='string'&&/^E(?:0[1-9]|1\d|20)$/.test(id)
const isShift=id=>typeof id==='string'&&/^D[1-7][ABC]$/.test(id)
const positive=n=>Number.isSafeInteger(n)&&n>0

// Check the previous JSON snapshot before taking it into the database. Never modify the source file.
function validate(state) {
  const {data,plan,requests,records,version}=state
  if(!positive(version)||!data.synthetic||!Array.isArray(requests)||!Array.isArray(state.diff)||
    !records||typeof records!=='object'||Array.isArray(records)) throw Error('演示数据格式异常')
  const people=new Set(data.employees.map(p=>p.id)),shifts=new Set(data.shifts.map(s=>s.id))
  if(people.size!==20||data.employees.length!==20||shifts.size!==21||data.shifts.length!==21)throw Error('编号异常')
  for(const p of data.employees) {
    if(!isEmployee(p.id)||typeof p.trained!=='boolean')throw Error('员工数据异常')
    p.availability.forEach(validPeriod)
  }
  for(const s of data.shifts) {
    validPeriod(s)
    if(!isShift(s.id)||!positive(s.required)||s.required>20||!Array.isArray(plan[s.id]))throw Error('班次数据异常')
  }
  if(audit(data,plan).errors.length||requests.some(r=>!isEmployee(r.employee)||!isShift(r.shift)||!positive(r.id)))
    throw Error('班表校验未通过')
  for(const [employee,ledger] of Object.entries(records)) {
    if(!isEmployee(employee)||!Array.isArray(ledger.past))throw Error('工时记录异常')
    for(const row of ledger.current?[...ledger.past,ledger.current]:ledger.past) {
      const events=[]
      for(const e of row.events)record(events,e.kind,e.at)
      if(!events.length||!positive(row.id)||!positive(row.rateFen)||(phase(events)==='done')===(row===ledger.current))
        throw Error('工时状态异常')
      if(row!==ledger.current) {
        const {seconds,fen}=measure(events,row.rateFen)
        if(row.seconds!==seconds||row.fen!==fen)throw Error('结算记录异常')
      }
    }
  }
  return state
}

function atomic(db,work) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const value=work()
    db.exec('COMMIT')
    return value
  } catch(error) {
    try {db.exec('ROLLBACK')} catch {} // SQLite may already have rolled back on I/O failure.
    throw error
  }
}

// Only include known operation labels and canonical demo IDs. Never store the request body.
function target(cmd,state) {
  const type=cmd?.type
  if(!isAction(type)||type==='startup'||type==='unknown')return [logActions.unknown,null,null]
  const source=type==='handleRequest'?state.requests.find(r=>r.id===cmd.id):cmd
  const employee=['availability','request','handleRequest','train','start','pause','resume','finish'].includes(type)&&isEmployee(source?.employee)?source.employee:null
  const shift=['shift','request','handleRequest'].includes(type)&&isShift(source?.shift)?source.shift:null
  return [logActions[type],employee,shift]
}

// Parse in UTC first so calendar validation and midnight in Beijing do not depend on the host timezone.
function beijingMidnight(day) {
  if(day===undefined)return undefined
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day.startsWith('0000'))throw new RangeError('日期格式应为 YYYY-MM-DD。')
  const utc=Date.parse(day+'T00:00:00Z')
  if(!Number.isFinite(utc)||new Date(utc).toISOString().slice(0,10)!==day)throw new RangeError('请选择有效日期。')
  return utc-8*60*60*1000
}

function readLogs(db,params) {
  const {limit='20',before,outcome,employee,action,from,to}=Object.fromEntries(params)
  const integer=value=>/^[1-9]\d*$/.test(value)&&positive(Number(value))
  const keys=[...params.keys()]
  if(keys.length!==new Set(keys).size||keys.some(k=>!['limit','before','outcome','employee','action','from','to'].includes(k))||
    !integer(limit)||Number(limit)>100||(before!==undefined&&!integer(before))||
    (action!==undefined&&!isAction(action))||
    (outcome!==undefined&&!['ok','rejected'].includes(outcome))||(employee!==undefined&&!isEmployee(employee)))
    throw new RangeError('请检查日志筛选条件。')

  const first=beijingMidnight(from),last=beijingMidnight(to)
  if(first!==undefined&&last!==undefined&&first>last)throw new RangeError('开始日期不能晚于结束日期。')
  const where=[],args=[]
  if(before!==undefined){where.push('id < ?');args.push(Number(before))}
  if(outcome!==undefined){where.push('outcome = ?');args.push(outcome)}
  if(employee!==undefined){where.push('employee = ?');args.push(employee)}
  if(action!==undefined){where.push('action = ?');args.push(logActions[action])}
  if(first!==undefined){where.push('at >= ?');args.push(first)}
  if(last!==undefined){where.push('at < ?');args.push(last+86400000)}
  const sql='SELECT id,at,action,employee,shift,outcome,message,version FROM operation_log '+
    (where.length?'WHERE '+where.join(' AND '):'')+' ORDER BY id DESC LIMIT ?'
  const items=db.prepare(sql).all(...args,Number(limit)+1)
  const more=items.length>Number(limit)
  if(more)items.pop()
  return {items,nextBefore:more?items.at(-1).id:null}
}

export function openDatabase({directory,port,seed,memory=false}) {
  if(!memory)mkdirSync(directory,{recursive:true})
  const base=memory?null:join(directory,'demo-'+port)
  const db=new DatabaseSync(memory?':memory:':base+'.sqlite')
  try {
    let state,log
    atomic(db,()=>{
      db.exec(`
        CREATE TABLE IF NOT EXISTS snapshot (
          id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL
        ) STRICT;
        CREATE TABLE IF NOT EXISTS operation_log (
          id INTEGER PRIMARY KEY, at INTEGER NOT NULL, action TEXT NOT NULL,
          employee TEXT, shift TEXT, outcome TEXT NOT NULL CHECK(outcome IN ('ok','rejected')),
          message TEXT NOT NULL, version INTEGER NOT NULL
        ) STRICT;
        CREATE INDEX IF NOT EXISTS by_employee ON operation_log(employee,id);
        CREATE INDEX IF NOT EXISTS by_outcome ON operation_log(outcome,id);
        CREATE INDEX IF NOT EXISTS by_action ON operation_log(action,id);
        CREATE INDEX IF NOT EXISTS by_time ON operation_log(at);
      `)
      log=db.prepare('INSERT INTO operation_log(at,action,employee,shift,outcome,message,version) VALUES(?,?,?,?,?,?,?)')
      const previous=db.prepare('SELECT body FROM snapshot WHERE id=1').get()
      const migrate=!previous&&!memory&&existsSync(base+'.json')
      if(previous)state=validate(JSON.parse(previous.body))
      else {
        state=validate(migrate?JSON.parse(readFileSync(base+'.json','utf8')):create(seed))
        db.prepare('INSERT INTO snapshot(id,body) VALUES(1,?)').run(JSON.stringify(state))
      }
      log.run(Date.now(),logActions.startup,null,null,'ok',migrate?'已从旧版导入演示记录。':memory?'临时演示已启动。':'本机工作台已启动。',state.version)
    })
    const save=db.prepare("UPDATE snapshot SET body=? WHERE id=1 AND json_extract(body,'$.version')=?")
    function apply(cmd) {
      const at=Date.now(),subject=target(cmd,state)
      let result
      try {
        if(typeof cmd?.type!=='string')throw Error('无法识别这项操作。')
        result=transaction(state,cmd,seed,at)
      } catch(err) {
        // Domain errors contain fixed descriptions. Never expose native parser or type errors.
        const error=err.constructor===Error?err.message:'输入格式不正确。'
        log.run(at,...subject,'rejected',error,state.version)
        return {error,stale:!!err.stale}
      }
      atomic(db,()=>{
        // A second writer may have changed the snapshot after this process loaded it.
        if(save.run(JSON.stringify(result.state),state.version).changes!==1)throw Error('快照已改变，请重新启动工作台。')
        log.run(at,...subject,'ok',result.message,result.state.version)
      })
      state=result.state
      return {message:result.message}
    }
    return {
      get state(){return state},
      apply,
      logs:(params=new URLSearchParams())=>readLogs(db,params),
      close:()=>db.close()
    }
  } catch(error) {
    db.close()
    throw error
  }
}
