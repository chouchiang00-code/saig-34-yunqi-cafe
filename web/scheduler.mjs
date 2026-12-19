import {$,$$,icon,esc,tag,opt,peopleSelect,beijing,downloadCsv,modal,confirmDialog,notify,focusTo} from './ui.mjs'
import {DAYS} from './core/schedule.mjs'

const kind={A:['早班','sunrise'],B:['午班','sun'],C:['晚班','moon']}
const timing=s=>s.start+'–'+s.end
const dayTime=s=>DAYS[s.day]+' '+timing(s)
const hours=minutes=>Math.floor(minutes/60)+' 小时'+(minutes%60?' '+minutes%60+' 分':'')
const roster=ids=>ids.length?ids.join('、'):'空岗'
const sortedWindows=windows=>windows.map(dayTime).join('，')||'本周未登记时段'
const employeeTag=(p)=>p.trained?tag('已培训','ok'):tag('待培训','pending')
let tab='week', editing='E01'
export function schedulePage(cx) {
  const {state:s,now,submit,render}=cx, {audit:a,data,requests}=s, d=beijing(now())
  const pending=requests.filter(r=>r.status==='待处理').length
  const attention=a.slots.filter(x=>x.missing)
  const personCount=a.people.filter(p=>p.assigned.length).length
  const weekTotal=a.people.reduce((n,p)=>n+p.minutes,0)
  const totalHours=Number((weekTotal/60).toFixed(1))
  const warning=attention.length>0
  return `<div class="page-head">
    <div><h1>本周排班</h1><p class="sub">${icon('calendar')}${d.week}<span aria-hidden="true"> · </span>每周循环</p></div>
    <div class="button-row"><button id="edit" class="base">${icon('edit')}编辑可用时段</button><button class="primary" id="replan">${icon('refresh')}重新排班</button></div>
  </div>
  <section class="banner" aria-label="本周排班概览">
    <div class="banner-content">
      <div class="banner-top"><span>${icon(warning?'alert':'shield')}${warning?'有班次待补岗':'全部班次已排满'}</span><span>${a.slots.length} 个班次 · 共 ${totalHours} 工时</span></div>
      <dl class="metrics">
        <div><dt>排班人次</dt><dd>${a.covered}<small> / ${a.need}</small></dd></div>
        <div><dt>已排员工</dt><dd>${personCount}<small> / ${data.employees.length}</small></dd></div>
        <div><dt>待补人次</dt><dd class="${warning?'highlight':''}">${a.missing}</dd></div>
        <div><dt>时段违规</dt><dd>${a.errors.length}</dd></div>
      </dl>
    </div>
    <img class="cafe-art" src="/illustration.svg" alt="">
  </section>
  ${warning?`<section class="warning" aria-labelledby="gaps-title"><h2 id="gaps-title">${icon('alert')}${attention.length} 个班次待补岗</h2>
    ${attention.map(x=>`<div><p><b>${x.id} · ${dayTime(x)} 缺 ${x.missing} 人</b>　${x.reason}</p><button class="text-button" data-shift="${x.id}">调整需求${icon('arrow')}</button></div>`).join('')}</section>`:''}
  <section class="panel board" aria-label="班表与校验">
    <div class="toolbar"><div class="segments" role="group" aria-label="查看范围">
      ${[['week','周班表'],['audit','全员校验'],['requests','调班申请'+(pending?' ('+pending+')':'')]].map(([key,name])=>`<button id="tab-${key}" data-view="${key}" aria-pressed="${tab===key}">${name}</button>`).join('')}
      </div>
      <button id="export" class="quiet">${icon('download')}导出核验表</button>
    </div>
    ${tab==='week'?weekGrid(a,d):tab==='audit'?auditTable(a,data):requestsTable(s)}
    <div class="board-foot">
      <span>${icon('shield')}整班在可用时段内 · 同一员工不能同时上两班</span>
      <button id="restore" class="text-button">恢复示例班表</button>
    </div>
  </section>
  <section class="panel changes" aria-label="上次排班结果">
    <h2>排班记录</h2><p>${esc(s.note)}</p>${s.diff.length?`<ul>${s.diff.map(c=>`<li><b>${c.id}</b>　${roster(c.old)} <span aria-hidden="true">→</span><span class="sr">变为</span> ${roster(c.now)}</li>`).join('')}</ul>`:'<p class="muted">与上一次相比，没有人员变动。</p>'}
  </section>`
}

function weekGrid(a,d) {
  const shiftButton=(s,compact=false)=>{
    const [name]=kind[s.id.at(-1)]
    const label=`${DAYS[s.day]}${name} ${s.id}，${timing(s)}，已排 ${s.assigned.length} 人，需要 ${s.required} 人，${roster(s.assigned)}。编辑班次`
    return `<button class="slot ${s.missing?'shortage':''}" data-shift="${s.id}" aria-describedby="slot-${compact?'mobile':'week'}-${s.id}">
      <span class="slot-top"><span>${compact?name+' · ':''}${s.id}</span><span class="capacity">${s.assigned.length}/${s.required}</span></span>
      <span class="crew">${s.assigned.map(id=>`<span>${id}</span>`).join('')}${s.missing?`<span class="gap">缺${s.missing}</span>`:''}</span>
      ${compact||s.start!=={A:'09:00',B:'13:00',C:'16:00'}[s.id.at(-1)]||s.end!=={A:'12:00',B:'16:00',C:'19:00'}[s.id.at(-1)]?`<span class="actual-time">${timing(s)}</span>`:''}
      </button><span hidden id="slot-${compact?'mobile':'week'}-${s.id}">${label}</span>`
  }
  const dayHeader=(day)=>`${DAYS[day]} <span>${d.dates[day-1].getUTCDate()} 日</span>${day===d.day?'<b class="today">今</b>':''}`
  return `<div class="week-grid">
    <table class="calendar"><caption class="sr">本周班表。每格显示已排人数和需求，按回车可修改班次。</caption>
      <thead><tr><th scope="col">班次</th>${DAYS.slice(1).map((_,i)=>`<th scope="col" class="${i+1===d.day?'now':''}">${dayHeader(i+1)}</th>`).join('')}</tr></thead>
      <tbody>${Object.entries(kind).map(([letter,[name,ic]])=>{
        const list=a.slots.filter(s=>s.id.endsWith(letter)), same=list.every(s=>timing(s)===timing(list[0]))
        return `<tr class="block-${letter}"><th scope="row"><strong>${icon(ic)}${name}</strong><span>${same?timing(list[0]):'时段有调整'}</span></th>
          ${list.map(s=>`<td class="${s.day===d.day?'now':''}">${shiftButton(s)}</td>`).join('')}</tr>`
      }).join('')}</tbody>
    </table>
  </div>
  <div class="mobile-week">${DAYS.slice(1).map((_,i)=>`<section class="day"><h3>${dayHeader(i+1)}</h3><div>${a.slots.filter(s=>s.day===i+1).map(s=>shiftButton(s,true)).join('')}</div></section>`).join('')}</div>
  <p class="hint">${icon('edit')}点击班次可调整时段和需求。右上角数字为已排人数 / 需求人数。</p>`
}
function auditTable(a,data) {
  const workloads=a.people.map(p=>p.minutes)
  const low=Math.min(...workloads), high=Math.max(...workloads)
  return `<div class="audit-heading"><div><h2>逐人核验 · ${a.people.length} 人</h2><p>${low===high?'每人 '+hours(low):'每人 '+hours(low)+' 至 '+hours(high)}，包含未排班人员。</p></div>${tag(a.errors.length+' 项违规',a.errors.length?'pending':'ok','shield')}</div>
    <div class="responsive-table">
      <table class="list audit-list"><caption class="sr">每位员工可用时段、所排班次、预计工时与违规原因</caption>
        <thead><tr>${['员工','全部可用时段','已排班次','计划工时','违规数','调整'].map(n=>`<th scope="col">${n}</th>`).join('')}</tr></thead>
        <tbody>${a.people.map((p,i)=>`<tr data-person="${p.id}">
          <th scope="row">${p.id}${employeeTag(data.employees[i])}</th>
          <td data-label="可用时段" class="avail-summary">${p.availability.map(w=>`<span>${dayTime(w)}</span>`).join('')||'本周未登记时段'}</td>
          <td data-label="已排班次">${p.assigned.map(s=>`<b class="shift-chip">${s}</b>`).join('')||'未排班'}</td>
          <td data-label="计划工时">${hours(p.minutes)}</td>
          <td data-label="违规数">${tag(String(p.issues.length),p.issues.length?'pending':'ok','check')}${p.issues.join('，')}</td>
          <td data-label="调整"><button class="text-button" data-edit="${p.id}" aria-label="编辑 ${p.id} 可用时段">编辑</button></td></tr>`).join('')}</tbody>
      </table>
    </div>`
}
function requestsTable(s) {
  return `<div class="request-list"><h2>调班申请</h2><p class="muted">同意后会按原可用时段寻找替班。若无人可接，将明确显示待补岗。</p>
  ${s.requests.map(r=>{
    const shift=s.data.shifts.find(v=>v.id===r.shift)
    return `<div class="request-item"><div><strong>${r.employee} · ${r.shift}</strong> ${dayTime(shift)}<br><small>申请于 ${beijing(r.at).full}</small></div>
    ${r.status==='待处理'?`<div class="button-row"><button data-reject="${r.id}">保留原班</button><button class="primary" data-accept="${r.id}">同意并重排</button></div>`:tag(r.status)}</div>`
  }).join('')||'<p class="empty">暂时没有调班申请。</p>'}</div>`
}

function exportAudit(s) {
  const a=s.audit
  downloadCsv('云栖咖啡-周排班核验',[
    ['虚构员工','可工作时段（北京时间）','已排班次','分钟','违规数','详情','培训'],
    ...a.people.map((p,i)=>[p.id,sortedWindows(p.availability),roster(p.assigned),p.minutes,p.issues.length,p.issues.join('，'),s.data.employees[i].trained?'已培训':'待培训']),
    [],['班号','日期','开始','结束','需求','已排','待补','名单','建议'],
    ...a.slots.map(t=>[t.id,DAYS[t.day],t.start,t.end,t.required,t.assigned.length,t.missing,roster(t.assigned),t.reason]),
    [],['班次调整','原名单','新名单'],...s.diff.map(c=>[c.id,roster(c.old),roster(c.now)])
  ])
}
function editAvailability(cx,id=editing) {
  const {state:{data},submit}=cx
  editing=id
  const p=data.employees.find(x=>x.id===id)
  modal('编辑可用时段',`<form id="edit-form">
    <label for="employee-edit" class="field inline">演示员工<select id="employee-edit">${peopleSelect(data,id)}</select></label>
    <p class="muted">可添加多段时间。整班须落在同一段内，保存后将核对全员班表。</p>
    <div class="periods"><div class="period headings" aria-hidden="true"><span>星期</span><span>开始</span><span>结束</span><span></span></div><div id="rows"></div></div>
    <button id="new-row" type="button" class="text-button">${icon('add')}添加时段</button>
    <div class="form-foot"><button type="button" id="no-save">取消</button><button type="submit" id="save-edit" class="primary">${icon('refresh')}保存并重新排班</button></div>
    </form>`)
  const rows=$('#rows')
  function numberRows(){
    $$('.period',rows).forEach((row,i)=>{
      for(const [q,l] of [['select','星期'],['.from','开始时间'],['.to','结束时间'],['button','删除']]) $(q,row).setAttribute('aria-label',id+' 第 '+(i+1)+' 段 '+l)
    })
  }
  function addRow(t,focus=false){
    const div=document.createElement('div')
    div.className='period'
    div.innerHTML=`<select>${DAYS.slice(1).map((day,i)=>opt(i+1,day,t.day)).join('')}</select><input type="time" class="from" required value="${t.start}"><input type="time" class="to" required value="${t.end}"><button type="button" class="remove-row" title="删除该段">${icon('minus')}</button>`
    const mark=()=>{div.dataset.day=$('select',div).value}
    $('select',div).onchange=mark;mark()
    $('button',div).onclick=()=>{const target=div.nextElementSibling||div.previousElementSibling;div.remove();numberRows();(target?$('select',target):$('#new-row')).focus()}
    rows.append(div);numberRows()
    if(focus)$('select',div).focus()
  }
  p.availability.forEach(t=>addRow(t))
  $('#employee-edit').onchange=e=>{editAvailability(cx,e.target.value);focusTo('#employee-edit')}
  $('#new-row').onclick=()=>addRow({day:1,start:'09:00',end:'12:00'},true)
  $('#no-save').onclick=()=>$('#modal').close()
  $('#edit-form').onsubmit=async e=>{
    e.preventDefault()
    const periods=$$('.period',rows).map(row=>({day:+$('select',row).value,start:$('.from',row).value,end:$('.to',row).value}))
    const i=periods.findIndex(w=>w.end<=w.start)
    if(i!==-1) {notify('第 '+(i+1)+' 段结束时间须晚于开始时间。',true);$$('.to',rows)[i].focus();return}
    const ok=await submit({type:'availability',employee:id,periods},'#edit')
    if(ok) window.scrollTo(0,0)
  }
}
function editShift(cx,id){
  const {state:{audit:a},submit}=cx, s=a.slots.find(x=>x.id===id)
  modal('调整班次 · '+id,`<form id="edit-shift">
    <p><b>${DAYS[s.day]} ${kind[id.at(-1)][0]}</b>　原名单 ${roster(s.assigned)}</p>
    <p class="muted">当前可覆盖整班的员工有 ${s.fit} 人。时段修改后将自动处理重叠与缺岗。</p>
    <div class="form-grid">
      <label class="field">开始<input id="shift-from" required type="time" value="${s.start}"></label>
      <label class="field">结束<input id="shift-to" required type="time" value="${s.end}"></label>
      <label class="field">需求人数<input type="number" min="1" max="20" required id="required" value="${s.required}"></label>
    </div><div class="form-foot"><button type="button" id="no-save">取消</button><button class="primary" type="submit">保存并重新排班</button></div>
  </form>`)
  $('#no-save').onclick=()=>$('#modal').close()
  $('#edit-shift').onsubmit=e=>{e.preventDefault();submit({type:'shift',shift:id,start:$('#shift-from').value,end:$('#shift-to').value,required:+$('#required').value},'#tab-week')}
}
export function bindSchedule(cx) {
  const {state:s,submit,render}=cx
  $('#edit').onclick=()=>editAvailability(cx)
  $('#replan').onclick=()=>submit({type:'replan'},'#replan')
  $('#restore').onclick=()=>confirmDialog('恢复示例班表','可用时段、用人需求和调班记录将恢复初始状态。已完成的培训及工时记录会保留。','确认恢复',()=>submit({type:'restorePlan',confirm:true},'#restore'))
  $('#export').onclick=()=>exportAudit(s)
  $$('[data-view]').forEach(b=>b.onclick=()=>{tab=b.dataset.view;render('#tab-'+tab)})
  $$('[data-edit]').forEach(b=>b.onclick=()=>editAvailability(cx,b.dataset.edit))
  $$('[data-shift]').forEach(b=>b.onclick=()=>editShift(cx,b.dataset.shift))
  $$('[data-accept],[data-reject]').forEach(b=>b.onclick=()=>{
    const accept=!!b.dataset.accept, id=+(b.dataset.accept||b.dataset.reject)
    const r=s.requests.find(x=>x.id===id)
    confirmDialog(accept?'同意调班并重排':'保留原班',accept?`同意 ${r.employee} 退出 ${r.shift}？无人可接时将保留缺岗，直到恢复示例班表。`:`保留 ${r.employee} 的 ${r.shift} 班次并结束申请？`,'确认处理',()=>submit({type:'handleRequest',id,accept},'#tab-requests'))
  })
}
