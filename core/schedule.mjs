// 日历中的时刻均为北京时间。同日区间左闭右开，可首尾相接。
export const DAYS = ['','周一','周二','周三','周四','周五','周六','周日']
export const minute = t => {
  if (typeof t !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)) throw Error('时间请填写 00:00 到 23:59，格式如 09:30。')
  return Number(t.slice(0,2))*60 + Number(t.slice(3))
}
export const duration = t => minute(t.end)-minute(t.start)
export const covers = (w,s) => w.day===s.day && w.start<=s.start && w.end>=s.end
export const overlap = (a,b) => a.day===b.day && a.start<b.end && b.start<a.end
export const candidates = (s,people) => people.filter(p => p.availability.some(w => covers(w,s)) && !p.excused?.includes(s.id))
export function validPeriod(p) {
  if (!Number.isInteger(p?.day) || p.day < 1 || p.day > 7 || duration(p)<=0) throw Error('结束时间需要晚于开始时间。请按周一到周日填写当天的可用区间。')
  return {day:p.day,start:p.start,end:p.end}
}
function validate(data) {
  const {employees,shifts}=data
  if (new Set(employees.map(p=>p.id)).size!==employees.length || new Set(shifts.map(s=>s.id)).size!==shifts.length) throw Error('存在重复编号。')
  for (const p of employees) for (const w of p.availability) validPeriod(w)
  for (const s of shifts) {
    validPeriod(s)
    if (!Number.isInteger(s.required) || s.required<1 || s.required>20) throw Error('需求人数应为 1 到 20 之间的整数。')
  }
}

// Min-cost max-flow. Residual reverse edges enable an already assigned person to move.
// A unit edge per (shift, person) prevents double-counting the same person.
class Flow {
  graph=[]
  add(){ this.graph.push([]); return this.graph.length-1 }
  edge(a,b,cap,cost) {
    const f={to:b,cap,cost}, r={to:a,cap:0,cost:-cost}
    f.rev=r; r.rev=f; this.graph[a].push(f); this.graph[b].push(r); return f
  }
  solve(s,t) {
    const g=this.graph
    for (;;) {
      const d=new Array(g.length).fill(Infinity), via=[], q=[s], queued=new Set(q)
      d[s]=0
      for (let k=0;k<q.length;k++) {
        const v=q[k]; queued.delete(v)
        for (const e of g[v]) if (e.cap && d[e.to]>d[v]+e.cost) {
          d[e.to]=d[v]+e.cost; via[e.to]=e
          if (!queued.has(e.to)) { q.push(e.to); queued.add(e.to) }
        }
      }
      if (!via[t]) return
      for (let v=t;v!==s;) { const e=via[v]; e.cap--; e.rev.cap++; v=e.rev.to }
    }
  }
}

function flowPlan({employees,shifts},prev) {
  const plan=Object.fromEntries(shifts.map(s=>[s.id,[]]))
  const f=new Flow(), source=f.add(), sink=f.add(), slots=new Map(), refs=[]
  const days=DAYS.slice(1).map((_,i)=>shifts.filter(s=>s.day===i+1))
  for (const p of employees) {
    const n=f.add()
    // Marginal costs of a quadratic spread in weekly loads. Avoid additional shifts on a day on ties.
    for(let k=0;k<shifts.length;k++) f.edge(n,sink,1,10000*k)
    for (const [day,group] of days.entries()) {
      const m=f.add(); slots.set(p.id+'/'+(day+1),m)
      const intersects=group.some(s=>group.some(x=>s!==x && overlap(s,x)))
      const cap=intersects?1:group.length
      for(let k=0;k<cap;k++) f.edge(m,n,1,100*k)
    }
  }
  for(const s of shifts) {
    const n=f.add(); f.edge(source,n,s.required,0)
    for(const p of candidates(s,employees)) {
      const e=f.edge(n,slots.get(p.id+'/'+s.day),1,prev[s.id]?.includes(p.id)?0:1)
      refs.push({e,p,s})
    }
  }
  f.solve(source,sink)
  for(const {e,p,s} of refs) if (!e.cap) plan[s.id].push(p.id)
  return plan
}

// Exact day subproblem: enumerate non-overlapping shift subsets for this person.
// Each vector of filled capacities retains only the best valid assignment.
// For the editable three-shift days this has at most 21^3 vectors per person.
function rebalanceDay(data,plan,day,prev) {
  const group=data.shifts.filter(s=>s.day===day)
  if (!group.length) return
  const eligible=group.map(s=>new Set(candidates(s,data.employees).map(p=>p.id)))
  const lengths=group.map(duration)
  let states = new Map([['',{fill:Array(group.length).fill(0),cost:0,total:0}]])
  for (const p of data.employees) {
    const before=data.shifts.reduce((sum,s)=>sum+(s.day!==day && plan[s.id].includes(p.id)?duration(s):0),0)
    const choices=[{idx:[],minutes:0,changes:0}]
    for(let i=0;i<group.length;i++) if (eligible[i].has(p.id)) {
      for(let j=choices.length-1;j>=0;j--) {
        const c=choices[j]
        if(c.idx.some(k=>overlap(group[k],group[i]))) continue
        choices.push({idx:c.idx.concat(i), minutes:c.minutes+lengths[i], changes:c.changes+(prev[group[i].id]?.includes(p.id)?0:1)})
      }
    }
    if (choices.length===1) continue
    const next=new Map()
    for (const st of states.values()) for (const c of choices) {
      if (c.idx.some(i=>st.fill[i]>=group[i].required)) continue
      const fill=st.fill.slice()
      for (const i of c.idx) fill[i]++
      const key=fill.join(','), cost=st.cost+((before+c.minutes)**2-before**2)*10000+c.idx.length**2*100+c.changes
      if (!next.has(key) || next.get(key).cost>cost) next.set(key,{fill,cost,total:st.total+c.idx.length,from:st,person:p.id,idx:c.idx})
    }
    states=next
  }
  let best
  for (const st of states.values()) if (!best || best.total<st.total || (best.total===st.total && best.cost>st.cost)) best=st
  for (const s of group) plan[s.id]=[]
  for (let st=best;st?.from;st=st.from) for(const i of st.idx) plan[group[i].id].unshift(st.person)
}

export function schedule(data,prev={}) {
  validate(data)
  const plan=flowPlan(data,prev)
  const varied=new Set(data.shifts.map(duration)).size>1
  const mixed=data.shifts.some(s=>data.shifts.some(o=>s!==o&&overlap(s,o)))
  if (mixed || varied) {
    for(let pass=0;pass<4;pass++) {
      const old=JSON.stringify(plan)
      for(let day=1;day<=7;day++) rebalanceDay(data,plan,day,prev)
      if (JSON.stringify(plan)===old) break
    }
  }
  const check=audit(data,plan)
  if (check.errors.length) throw Error('核对未通过，已保留原排班。')
  return plan
}

// A separate audit does not consult flow edges, availability caches, or optimization costs.
export function audit(data,plan) {
  const errors=[], people=[], slots=[]
  let covered=0, need=0
  const ids=data.employees.map(p=>p.id)
  for (const p of data.employees) {
    const assigned=data.shifts.filter(s=>plan[s.id]?.includes(p.id)).sort((a,b)=>a.day-b.day||a.start.localeCompare(b.start))
    const issues=[]
    let minutes=0
    for(let i=0;i<assigned.length;i++) {
      const s=assigned[i]
      minutes+=minute(s.end)-minute(s.start)
      if (!p.availability.some(w=>w.day===s.day && minute(w.start)<=minute(s.start) && minute(w.end)>=minute(s.end))) issues.push(s.id+' 超出可用时间')
      if (p.excused?.includes(s.id)) issues.push(s.id+' 未执行调班')
      for(const t of assigned.slice(0,i)) if (t.day===s.day && minute(t.end)>minute(s.start)) issues.push(t.id+' 与 '+s.id+' 冲突')
    }
    people.push({id:p.id,availability:p.availability,assigned:assigned.map(s=>s.id),minutes,issues})
    errors.push(...issues.map(msg=>p.id+' '+msg))
  }
  for (const s of data.shifts) {
    const list=plan[s.id]??[], n=new Set(list).size
    if (n!==list.length||n>s.required||list.some(id=>!ids.includes(id))) errors.push(s.id+' 名单无效')
    need+=s.required; covered+=n
    const fit=candidates(s,data.employees).length
    const missing=Math.max(0,s.required-n)
    const reason=missing?(fit<s.required?'覆盖整班且可排的员工只有 '+fit+' 人。请协商延长可用时段，或缩短本班。':'可用员工在同一时间另有班次。请错开重叠时段或增加人选。'):''
    slots.push({...s,assigned:list,missing,fit,reason})
  }
  for (const key of Object.keys(plan)) if (!data.shifts.some(s=>s.id===key)) errors.push(key+' 未知班次')
  return {people,slots,need,covered,errors,missing:need-covered}
}

export function changes(shifts,prev,next) {
  return shifts.filter(s=>[...(prev[s.id]||[])].sort().join()!==[...next[s.id]].sort().join())
    .map(s=>({id:s.id,old:prev[s.id]||[],now:next[s.id]}))
}