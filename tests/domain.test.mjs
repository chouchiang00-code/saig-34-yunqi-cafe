import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {schedule,audit,changes} from '../core/schedule.mjs'
import {record,measure,historical,toFen,cents,money} from '../core/clock.mjs'
import {create,transaction} from '../core/store.mjs'
const seed=JSON.parse(readFileSync(new URL('../data/cafe34.json',import.meta.url),'utf8'))
const fresh=()=>structuredClone(seed)
const intTime=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
const time=(start,end,day=1)=>({day,start:intTime(start),end:intTime(end)})
const person=(id,availability)=>({id,availability})
const shift=(id,start,end,required=1)=>({id,required,...time(start,end)})
const go=(state,cmd,now)=>transaction(state,{...cmd,version:state.version},seed,now).state
const later=(s,type,at,extra={})=>go(s,{type,employee:'E04',session:s.records.E04?.current?.id,...extra},at)

test('01 全员基准 · 20 人 120 时段 21 班 40 人次，逐人 2 班 360 分钟，每天最多 1 班',()=>{
  const d=fresh(), plan=schedule(d), a=audit(d,plan)
  assert.deepEqual([d.employees.length,d.employees.flatMap(p=>p.availability).length,d.shifts.length,a.need,a.covered],[20,120,21,40,40])
  assert.equal(d.employees.filter(p=>p.trained).length,15)
  for(const p of a.people) {
    assert.equal(p.assigned.length,2)
    assert.equal(p.minutes,360)
    assert.equal(new Set(p.assigned.map(x=>x[1])).size,2)
    assert.deepEqual(p.issues,[])
  }
  assert.deepEqual(a.errors,[])
  assert.deepEqual(schedule(d,plan),plan)
  assert.deepEqual(d,seed)
})
test('02 截止提前 1 分钟只缺 D5C 一人，恢复后重排 40 人次',()=>{
  const d=fresh(), old=schedule(d), row=d.employees[0].availability.find(w=>w.day===5)
  row.end='18:59'
  const next=schedule(d,old), result=audit(d,next)
  assert.equal(result.missing,1)
  assert.deepEqual(result.slots.filter(s=>s.missing).map(x=>x.id),['D5C'])
  assert.deepEqual(changes(d.shifts,old,next),[{id:'D5C',old:['E01','E03'],now:['E03']}])
  row.end='19:00'
  assert.equal(audit(d,schedule(d,next)).covered,40)
})
test('03 重叠班 A 与 B · 让受限人员接 A，保留全时人员接 B',()=>{
  const d={employees:[person('E01',[time(540,720)]),person('E02',[time(540,660)])],shifts:[shift('A',540,660),shift('B',600,720)]}
  assert.deepEqual(schedule(d),{A:['E02'],B:['E01']})
})
test('04 首尾相接允许，非传递重叠保留可排的 A 和 C，不能拼接两个空档覆盖整班',()=>{
  const d={employees:[person('E01',[time(500,810)]),person('E02',[time(540,590),time(590,610)])],shifts:[shift('A',540,660),shift('B',600,720),shift('C',660,780)]}
  assert.deepEqual(schedule(d),{A:['E01'],B:[],C:['E01']})
  d.shifts=[shift('A',540,610)]
  d.employees.shift()
  assert.deepEqual(schedule(d),{A:[]})
})
test('05 全员无空档 · 保留 20 行零班员工和 40 个缺口',()=>{
  const d=fresh();for(const p of d.employees)p.availability=[]
  const a=audit(d,schedule(d))
  assert.equal(a.missing,40);assert.equal(a.people.length,20)
  assert(a.people.every(p=>p.minutes===0&&p.assigned.length===0))
  assert(a.slots.every(s=>s.reason))
})
test('06 发现越界、重叠、重复员工、未知班号、未知员工及异常需求',()=>{
  const d={employees:[person('E01',[time(530,640)])],shifts:[shift('A',540,640),shift('B',580,680)]}
  const a=audit(d,{A:['E01','E01'],B:['E01','E03'],C:[]})
  assert(a.errors.some(m=>m.includes('超出')))
  assert(a.errors.some(m=>m.includes('冲突')))
  assert.equal(a.errors.length,5)
  d.shifts[0].required=1.5;assert.throws(()=>schedule(d),/需求/)
  d.shifts[0].start='24:99';assert.throws(()=>schedule(d),/时间/)
})
function bruteForce(d) {
  let best=0
  const people=d.employees, load=Object.fromEntries(d.shifts.map(s=>[s.id,0]))
  function search(i,total) {
    if(i===people.length){best=Math.max(best,total);return}
    const p=people[i]
    for(let mask=0;mask<2**d.shifts.length;mask++){
      const list=d.shifts.filter((_,k)=>(mask>>k)&1)
      if(list.some(s=>load[s.id]>=s.required||!p.availability.some(w=>w.day===s.day&&w.start<=s.start&&w.end>=s.end)))continue
      if(list.some(s=>list.some(t=>s!==t&&s.start<t.end&&s.end>t.start)))continue
      for(const s of list) load[s.id]++
      search(i+1,total+list.length)
      for(const s of list) load[s.id]--
    }
  }
  search(0,0);return best
}
test('07 300 组固定种子新输入 · 独立穷举 1–4 人，核对覆盖最大值与全部冲突',()=>{
  let x=5417
  const rnd=n=>{x=(1664525*x+1013904223)>>>0;return x%n}
  for(let k=0;k<300;k++){
    const d={employees:Array.from({length:1+rnd(4)},(_,i)=>person('E0'+(i+1),[time(420+rnd(9)*30,720+rnd(8)*30)])),shifts:Array.from({length:3},(_,i)=>{
      const start=450+rnd(10)*30
      return shift('S'+i,start,start+30+rnd(6)*30,1+rnd(2))
    })}
    const a=audit(d,schedule(d))
    assert.deepEqual(a.errors,[])
    assert.equal(a.covered,bruteForce(d),'case '+k+' '+JSON.stringify(d))
  }
})
test('08 上岗前必须培训，记录打卡时间与重复防护，非法编号拒绝',()=>{
  const s=create(seed)
  assert.throws(()=>later(s,'start',1),/培训/)
  assert.throws(()=>later(s,'train',2),/确认/)
  assert.throws(()=>go(s,{type:'train',employee:'E21',confirm:true}),/编号/)
  const a=later(s,'train',300,{confirm:true})
  assert.equal(a.data.employees[3].trainedAt,300)
  assert.throws(()=>later(a,'train',301,{confirm:true}),/已完成/)
  assert.equal(s.data.employees[3].trained,false)
})
test('09 09:00–10:10，暂停 15 分，状态序列化后继续，净 3300 秒和 2200 分',()=>{
  let s=later(create(seed),'train',1,{confirm:true})
  s=later(s,'start',540*60000);s=later(s,'pause',560*60000)
  const copy=JSON.parse(JSON.stringify(s))
  assert.equal(measure(copy.records.E04.current.events,2400,570*60000).seconds,1200)
  s=later(copy,'resume',575*60000)
  assert.throws(()=>later(s,'finish',610*60000),/确认/)
  s=later(s,'finish',610*60000,{confirm:true})
  assert.equal(s.records.E04.past.length,1)
  assert.equal(s.records.E04.past[0].seconds,3300)
  assert.equal(s.records.E04.past[0].fen,2200)
  assert.throws(()=>later(s,'finish',611*60000,{confirm:true}),/重复计费/)
  assert.equal(s.records.E04.past.length,1)
})
test('10 休息中下岗，短秒合并后计费，半分四舍五入，拒绝非法时薪',()=>{
  const events=[]
  for(const [kind,at] of [['start',10],['pause',1010],['resume',2200],['pause',3200],['finish',9990]])record(events,kind,at)
  const z=measure(events,2400)
  assert.equal(z.workMs,2000);assert.equal(z.seconds,2);assert.equal(z.fen,1)
  assert.equal(z.pauseMs,7980)
  assert.equal(cents(1,1800),1);assert.equal(cents(1,1799),0)
  assert.equal(money(toFen('26.3')),'26.30')
  for(const bad of ['0','-24','24.001','四','1e3'])assert.throws(()=>toFen(bad))
})
test('11 累加毫秒后取整，防止把每段不足一秒的工时丢掉',()=>{
  const ev=[]
  for(const [kind,at] of [['start',0],['pause',620],['resume',1020],['finish',1520]])record(ev,kind,at)
  const z=measure(ev,3600);assert.equal(z.seconds,1);assert.equal(z.fen,1)
  assert.throws(()=>record(ev,'finish',1600))
})
test('12 跨日时刻、两次暂停、次日标记及重叠时段输入保护',()=>{
  const form={start:'23:40',finish:'01:00',overnight:true,rate:'24.00',breaks:[{start:'23:50',end:'00:05',endNext:true},{start:'00:15',startNext:true,end:'00:25',endNext:true}]}
  const z=historical(form)
  assert.equal(z.seconds,3300);assert.equal(z.fen,2200)
  assert.throws(()=>historical({...form,overnight:false}))
  form.breaks[1].start='00:01'
  assert.throws(()=>historical(form),/重叠/)
})
test('13 拒绝时间倒退、错误会话和旧版本重试，不写入重复记录',()=>{
  let s=later(create(seed),'train',1,{confirm:true})
  const first={version:s.version,type:'start',employee:'E04'}
  s=transaction(s,first,seed,300).state
  assert.throws(()=>transaction(s,first,seed,301),/其他窗口/)
  assert.throws(()=>later(s,'pause',299),/时间顺序/)
  assert.throws(()=>later(s,'pause',333,{session:0}),/切换/)
  assert.throws(()=>later(s,'start',334),/重复/)
  assert.equal(s.records.E04.current.events.length,1)
})
test('14 调班审批需重新匹配，恢复示例班表只重置排班，复位须单独确认',()=>{
  let s=later(create(seed),'train',2,{confirm:true})
  s=go(s,{type:'request',employee:'E01',shift:'D5C'})
  assert.throws(()=>go(s,{type:'request',employee:'E01',shift:'D5C'}))
  s=go(s,{type:'handleRequest',id:s.requests[0].id,accept:true})
  assert.deepEqual(s.plan.D5C,['E03']);assert.equal(audit(s.data,s.plan).missing,1)
  s=go(s,{type:'restorePlan',confirm:true})
  assert.equal(s.plan.D5C.length,2);assert.equal(s.data.employees[3].trainedAt,2)
  assert.throws(()=>go(s,{type:'reset'}))
  s=go(s,{type:'reset',confirm:true})
  assert.equal(s.data.employees[3].trained,false)
})
test('15 重排只接受编号和时间字段，不能将额外文本保存在演示记录里',()=>{
  const s=create(seed)
  const a=go(s,{type:'availability',employee:'E01',periods:[{...time(500,590),extra:'opaque-field'}],extra:'opaque-field'})
  assert(!JSON.stringify(a).includes('opaque-field'))
  assert.throws(()=>go(a,{type:'availability',employee:'E01',periods:[time(400,400)]}))
  assert.throws(()=>go(a,{type:'availability',employee:'E01',periods:[time(400,500),time(400,500)]}))
  assert.throws(()=>go(a,{type:'shift',shift:'D5C',start:'12:00',end:'15:00',required:0}))
})
