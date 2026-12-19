import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,existsSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openDatabase} from '../core/database.mjs'
import {create,transaction} from '../core/store.mjs'
import seed from '../data/cafe34.json' with {type:'json'}

function fixture(t) {
  const directory=mkdtempSync(join(tmpdir(),'yunqi-db-'))
  const opened=new Set()
  t.after(()=>{
    for(const db of opened)db.close()
    rmSync(directory,{recursive:true,force:true})
  })
  return {
    directory,
    open(opts={}) {
      const db=openDatabase({directory,port:5555,seed,...opts})
      opened.add(db)
      return db
    },
    close(db){db.close();opened.delete(db)}
  }
}
function submit(db,type,changes={}) {
  const result=db.apply({type,version:db.state.version,...changes})
  assert(!result.error,result.error)
}
const filter=query=>new URLSearchParams(query)

test('内存模式不写文件，记录拒绝与过期操作，不保留无关输入',t=>{
  const f=fixture(t),db=f.open({memory:true})
  const marker='private-sample'
  assert(db.apply({type:'start',employee:'E04',version:1,transcript:marker}).error)
  assert(db.apply({type:'train',version:0,employee:'E04'}).stale)
  assert(db.apply({type:marker,version:1,employee:marker,shift:marker}).error)
  assert(db.apply({type:['train'],version:1,employee:'E04'}).error)
  assert.equal(db.state.version,1)
  const items=db.logs().items
  assert.equal(items.length,5)
  assert.equal(items.at(-1).action,'服务启动')
  assert(!JSON.stringify(items).includes(marker))
  assert.equal(db.logs(filter('outcome=rejected&employee=E04')).items.length,2)
  assert(!existsSync(join(f.directory,'demo-5555.sqlite')))
  assert.equal(f.open({memory:true}).logs().items.length,1)
})

test('旧 JSON 只导入一次，暂停和结算跨重启保留，各端口隔离，复位保留日志',t=>{
  const f=fixture(t),file=join(f.directory,'demo-5555.json')
  const employee='E04'
  const old=transaction(create(seed),{type:'train',employee,confirm:true,version:1},seed).state
  writeFileSync(file,JSON.stringify(old))
  let db=f.open()
  assert.deepEqual(db.state,old)
  assert.match(db.logs().items[0].message,/导入/)
  submit(db,'start',{employee})
  const session=db.state.records[employee].current.id
  submit(db,'pause',{employee,session})
  const paused=db.state
  f.close(db)
  db=f.open()
  assert.deepEqual(db.state,paused)
  submit(db,'resume',{employee,session})
  submit(db,'finish',{employee,session,confirm:true})
  assert(db.apply({version:db.state.version,type:'finish',employee,session,confirm:true}).error)
  f.close(db)
  db=f.open()
  assert.equal(db.state.records[employee].past.length,1)
  submit(db,'reset',{confirm:true})
  assert.deepEqual(db.state.records,{})
  assert.deepEqual(db.logs(filter('employee=E04&outcome=ok')).items.map(i=>i.action),['下岗结算','继续计时','暂停计时','上岗'])
  assert.equal(db.logs(filter('outcome=rejected')).items.length,1)
  assert.equal(f.open({port:5556}).logs().items.length,1)
  assert.equal(readFileSync(file,'utf8'),JSON.stringify(old))
})

test('无效旧数据不被覆盖，修正后仍可导入',t=>{
  const f=fixture(t),file=join(f.directory,'demo-5555.json')
  const raw=JSON.stringify({...create(seed),version:'bad'})
  writeFileSync(file,raw)
  assert.throws(()=>f.open())
  assert.equal(readFileSync(file,'utf8'),raw)
  writeFileSync(file,JSON.stringify(create(seed)))
  assert.match(f.open().logs().items[0].message,/导入/)
})

test('调班审批根据申请确定员工和班次，游标不受新增日志影响，拒绝非法筛选',t=>{
  const db=fixture(t).open({memory:true})
  submit(db,'request',{employee:'E01',shift:'D5C'})
  submit(db,'handleRequest',{id:db.state.requests[0].id,accept:true,employee:'E02',shift:'D2C'})
  const first=db.logs(filter('limit=1&employee=E01'))
  assert.equal(first.items[0].action,'处理调班')
  assert.equal(first.items[0].shift,'D5C')
  assert.equal(first.nextBefore,first.items[0].id)
  submit(db,'replan')
  const rest=db.logs(filter('employee=E01&before='+first.nextBefore))
  assert.deepEqual(rest.items.map(i=>i.action),['申请调班'])
  assert.equal(rest.nextBefore,null)
  for(const s of ['employee=E99','outcome=no','limit=-1','limit=101','before=0','before=9007199254740993','limit=4&limit=6','employee=E01%27','abc=1'])
    assert.throws(()=>db.logs(filter(s)),RangeError)
})

test('日志写入失败时业务数据和内存状态一起回滚',t=>{
  const f=fixture(t),db=f.open()
  const other=new DatabaseSync(join(f.directory,'demo-5555.sqlite'))
  try {
    other.exec("CREATE TRIGGER fail_log BEFORE INSERT ON operation_log BEGIN SELECT RAISE(ABORT, 'test error'); END")
    assert.throws(()=>db.apply({type:'train',employee:'E04',confirm:true,version:1}),/test error/)
    assert.equal(db.state.version,1)
    assert.equal(db.logs().items.length,1)
    const original=JSON.parse(other.prepare('SELECT body FROM snapshot').get().body)
    assert.deepEqual(original,db.state)
    other.exec('DROP TRIGGER fail_log')
    submit(db,'train',{employee:'E04',confirm:true})
    assert.equal(db.state.version,2)
  } finally {other.close()}
})
