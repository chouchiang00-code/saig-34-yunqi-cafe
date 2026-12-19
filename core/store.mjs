import {schedule,audit,changes,validPeriod} from './schedule.mjs'
import {record,measure,phase,verbs,toFen} from './clock.mjs'

export function create(seed) {
  const data=structuredClone(seed)
  return {version:1,data,plan:schedule(data),diff:[],requests:[],records:{},updated:0,note:'已根据每人的可工作时段自动排班。'}
}
export function present(state) {
  return {...state,now:Date.now(),audit:audit(state.data,state.plan)}
}
function replan(next,note) {
  const old=next.plan
  next.plan=schedule(next.data,old)
  next.note=note
  next.diff=changes(next.data.shifts,old,next.plan)
  for(const r of next.requests) if (r.status==='待处理'&&!next.plan[r.shift].includes(r.employee)) r.status='已随重排解决'
}
function employeeOf(state,id){
  const p=state.data.employees.find(x=>x.id===id)
  if (!p) throw Error('请选择 E01 至 E20 中的演示编号。')
  return p
}
function validList(list) {
  if(!Array.isArray(list)||list.length>28) throw Error('每人最多可登记 28 段时间。')
  const result=list.map(validPeriod).sort((a,b)=>a.day-b.day||a.start.localeCompare(b.start)||a.end.localeCompare(b.end))
  if (result.some((a,i)=>i&&a.day===result[i-1].day&&a.start===result[i-1].start&&a.end===result[i-1].end)) throw Error('有重复的可用时段，请删除其中一项。')
  return result
}
export function transaction(state,command,seed,now=Date.now()) {
  if (command?.version!==state.version) throw Object.assign(Error('其他窗口已更新，本次操作没有写入。请核对最新状态后再试。'),{stale:true})
  const {type,employee,shift}=command
  let next=structuredClone(state)
  let message=''
  if (type==='reset') {
    if (command.confirm!==true) throw Error('请确认仅清除演示数据。')
    next=create(seed); message='本机演示已复位。'
  } else if(type==='restorePlan') {
    if(command.confirm!==true) throw Error('请确认恢复默认排班。')
    for(const p of next.data.employees) {
      p.availability=structuredClone(seed.employees.find(s=>s.id===p.id).availability)
      delete p.excused
    }
    next.data.shifts=structuredClone(seed.shifts)
    next.requests=[]
    next.plan=schedule(next.data)
    next.diff=changes(next.data.shifts,state.plan,next.plan)
    message=next.note='已恢复示例时段和班表，培训与计时记录保留。'
  } else if(type==='availability') {
    const p=employeeOf(next,employee)
    p.availability=validList(command.periods)
    message=employee+' 的可工作时段已保存并重新排班。'
    replan(next,message)
  } else if(type==='shift') {
    const s=next.data.shifts.find(x=>x.id===shift)
    if (!s) throw Error('没有该班次。')
    const {start,end,required}=command
    Object.assign(s,validPeriod({day:s.day,start,end}),{required})
    message=shift+' 的用人需求已更新并重新排班。'
    replan(next,message)
  } else if(type==='replan') {
    message='已按最新可工作时段重新排班。'; replan(next,message)
  } else if (type==='request') {
    const p=employeeOf(next,employee)
    if(!next.data.shifts.some(s=>s.id===shift)||!next.plan[shift].includes(p.id)) throw Error('该班次不在你的班表里。')
    if(next.requests.some(q=>q.status==='待处理'&&q.shift===shift&&q.employee===employee)) throw Error('已提交该班的调班申请。')
    next.requests.unshift({id:next.version,employee,shift,at:now,status:'待处理'})
    message='调班申请已交给排班员。在确认前仍按原班表执行。'
  } else if (type==='handleRequest') {
    const req=next.requests.find(r=>r.id===command.id&&r.status==='待处理')
    if(!req) throw Error('调班申请已处理。')
    if (command.accept===true) {
      const p=employeeOf(next,req.employee)
      p.excused=[...(p.excused||[]),req.shift]
      req.status='已同意'
      message=p.id+' 的调班申请已通过，已从 '+req.shift+' 移出。'
      replan(next,message)
    } else {
      req.status='保留原班'; message='已保留原班，请与员工另约时段。'
    }
    req.handled=now
  } else if(type==='train') {
    const p=employeeOf(next,employee)
    if(command.confirm!==true) throw Error('请阅读课程并确认完成后再打卡。')
    if(p.trained) throw Error('培训已完成，无需重复打卡。')
    p.trained=true;p.trainedAt=now;message=employee+' 培训完成，已记录打卡时间。'
  } else if (Object.hasOwn(verbs,type)) {
    const p=employeeOf(next,employee)
    if (!p.trained) throw Error('请先完成线上培训打卡，再上岗。')
    const ledger=next.records[p.id]??={past:[]}
    if(type==='start') {
      if(ledger.current) throw Error('已在计时，请勿重复上岗。')
      ledger.current={id:state.version,events:[],rateFen:toFen(next.data.hourly_rate_cny)}
    }
    if(!ledger.current) throw Error('当前没有上岗记录。已完成的结算不会重复计费。')
    const row=ledger.current
    if(type!=='start'&&command.session!==row.id) throw Error('本次计时已切换，请核对当前记录。')
    if(type==='finish'&&command.confirm!==true) throw Error('请再次确认下岗。')
    record(row.events,type,now)
    message=p.id+' 已'+verbs[type]+'。'
    if(phase(row.events)==='done') {
      const checked=measure(row.events,row.rateFen)
      ledger.past.unshift({...row,fen:checked.fen,seconds:checked.seconds})
      delete ledger.current
      message+='工时与金额已结算。'
    }
  } else throw Error('无法识别这项操作。')
  next.updated=now;next.version=state.version+1
  return {state:next,message}
}