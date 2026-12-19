import {$,$$,icon,esc,tag,peopleSelect,beijing,downloadCsv,confirmDialog,notify,focusTo} from './ui.mjs'
import {DAYS} from './core/schedule.mjs'
import {hms,money,measure,phase,historical,verbs,toFen} from './core/clock.mjs'
import {voiceMarkup,bindVoice,cancelVoice,readAloud,manualReply,prepareFeedback} from './voice.mjs'

const phaseText={working:'计时中',paused:'休息中',idle:'待上岗',done:'已结算'}
const frame=s=>DAYS[s.day]+' '+s.start+'–'+s.end
let ledgerTab='live', expanded=false
const sampleDefault=()=>({start:'09:00:00',finish:'10:10:00',overnight:false,rate:'24.00',breaks:[{start:'09:20:00',end:'09:35:00',startNext:false,endNext:false}]})
let sample=sampleDefault()
export function clearStaffUI(){ledgerTab='live';expanded=false;sample=sampleDefault()}
const employeePicker=(s,id)=>`<label class="employee-select">${icon('user')}演示员工<select id="employee" aria-label="选择演示员工">${peopleSelect(s.data,id)}</select></label>`
function current(cx) {
  const {state:s,id,now}=cx, p=s.data.employees.find(x=>x.id===id)
  const shifts=s.audit.slots.filter(x=>x.assigned.includes(id)).sort((a,b)=>a.day-b.day||a.start.localeCompare(b.start))
  const date=beijing(now()), today=shifts.filter(x=>x.day===date.day)
  const rows=s.records[id]||{past:[]}, active=rows.current
  const rate=active?.rateFen??toFen(s.data.hourly_rate_cny)
  const timing=measure(active?.events||[],rate,now())
  const dayText=`${id}，今天${DAYS[date.day]}，${today.length?today.map(s=>s.start+' 至 '+s.end+'，'+s.id).join('。'):'没有排班'}。`
  const weekText=`${id}，本周${shifts.length?shifts.map(frame).join('，'):'没有排班'}。`
  return {p,shifts,date,today,rows,active,rate,timing,dayText,weekText}
}
function lesson(p) {
  return `<section class="panel lesson" aria-labelledby="training-title">
    <div class="card-title"><h2 id="training-title">${icon('book')}线上培训</h2>${p.trained?tag('已完成','ok','check'):tag('上岗前必修','pending')}</div>
    ${p.trained?`<p class="completed">${p.trainedAt?'打卡时间 '+beijing(p.trainedAt).full:'示例中已完成培训，可直接上岗。'}</p>`:'<p class="muted">阅读下列三个步骤并打卡，完成后即可上岗。</p>'}
    <details id="training" ${expanded||!p.trained?'open':''}>
      <summary>远程接待与交接</summary>
      <ol class="lesson-content">
        <li><b>开工前，先检查</b><p>确认网络、耳机和设备连接正常，核对今天的班次。</p></li>
        <li><b>接待时，请先问候</b><p>复述顾客需求。不确定时请现场同事协助，不收集私人信息。</p></li>
        <li><b>离开前，做好交接</b><p>暂离请先暂停计时。确认交接完成，再下岗并核对工时。</p></li>
      </ol>
      <div class="button-row"><button class="quiet" id="read-lesson">${icon('audio')}朗读课程</button>
        ${p.trained?'':`<button class="primary" id="train">${icon('check')}我已学完，培训打卡</button>`}
      </div>
    </details>
  </section>`
}
export function staffPage(cx) {
  const {id,state:s}=cx,{p,shifts,date,today,rows,active,rate,timing,dayText}=current(cx)
  const state=timing.state
  return `<div class="page-head">
    <div><h1>我的工作台</h1><p class="sub">${icon('calendar')}${date.md} · ${DAYS[date.day]}<span>远程接待</span></p></div>
    ${employeePicker(s,id)}
  </div>
  <div class="staff-grid">
    <div class="stack primary-stack">
      <section aria-label="上岗计时" class="clock-panel">
        <div class="card-title">
          <h2>${icon('clock')}${id} · 上岗计时</h2>
          <span class="clock-state" id="phase">${phaseText[state]}</span>
        </div>
        <p class="clock-label">净工时</p>
        <div id="elapsed" class="digits" role="timer" aria-live="off">${hms(timing.seconds)}</div>
        <p class="totals" aria-live="off"><span>休息 <b id="rest">${hms(timing.rest)}</b></span><span>预计 <b id="pay">¥${money(timing.fen)}</b></span><span>时薪 ¥${money(rate)}</span></p>
        <div class="clock-actions">
          ${!active?`<button id="clock-start" class="warm" data-clock="start">${icon('play')}上岗</button>`:
          `<button id="clock-${state==='paused'?'resume':'pause'}" class="warm" data-clock="${state==='paused'?'resume':'pause'}">${icon(state==='paused'?'play':'pause')}${state==='paused'?'继续':'暂停'}</button>
          <button id="clock-finish" class="dark-outline" data-clock="finish">${icon('stop')}下岗</button>`}
          <a class="button dark-outline" id="view-ledger" href="#ledger">${icon('ledger')}工时明细</a>
        </div>
        <p class="clock-note">${p.trained?'现场演练可随时计时。暂停不计费，刷新后可继续。':'请先完成线上培训。待培训期间可排班。'}</p>
      </section>
      ${voiceMarkup()}
      ${rows.past.length?`<section class="panel last-bill"><div><h2>最近一次结算</h2><p>${beijing(rows.past[0].events.at(-1).at).short} 下岗 · 净工时 ${hms(rows.past[0].seconds)}</p></div><strong>¥${money(rows.past[0].fen)}</strong></section>`:''}
    </div>
    <div class="stack">
      <section class="panel shifts" aria-labelledby="my-shifts">
        <div class="card-title"><h2 id="my-shifts">${icon('calendar')}我的班次</h2><button class="text-button" id="today-button">查看今日班次</button></div>
        <p class="day-summary" tabindex="-1" id="day-summary">${dayText}</p>
        <h3>本周共 ${shifts.length} 班</h3>
        <ul class="shift-list">${shifts.map(sh=>{
          const waiting=s.requests.some(r=>r.status==='待处理'&&r.employee===id&&r.shift===sh.id)
          return `<li><span><b>${sh.id}</b> ${frame(sh)}</span>${waiting?tag('调班处理中','pending'):`<button type="button" class="text-button" data-request="${sh.id}" aria-label="申请调班 ${sh.id}">申请调班</button>`}</li>`
        }).join('')||'<li>本周暂无安排。</li>'}</ul>
        ${s.requests.filter(r=>r.employee===id&&r.status!=='待处理').slice(0,3).map(r=>`<p class="muted">${r.shift} 调班 · ${r.status}</p>`).join('')}
      </section>
      ${lesson(p)}
    </div>
  </div>`
}
export function tickClock(cx) {
  if(!$('#elapsed')) return
  const record=cx.state.records[cx.id]?.current
  if(!record)return
  const z=measure(record.events,record.rateFen,cx.now())
  $('#elapsed').textContent=hms(z.seconds)
  $('#rest').textContent=hms(z.rest)
  $('#pay').textContent='¥'+money(z.fen)
}
function pick(cx) {
  $('#employee').onchange=e=>{
    cancelVoice()
    expanded=false
    cx.pickEmployee(e.target.value)
  }
}
function showLesson(){
  expanded=true
  $('#training').open=true
  $('#training summary').focus()
}
function courseText(){
  return $$('.lesson-content li').map(el=>Array.from(el.children).map(ch=>ch.textContent).join('。')).join(' ')
}
export function bindStaff(cx) {
  const {id,state:s,submit}=cx
  const {p,active,dayText,weekText}=current(cx)
  pick(cx)
  $('#training').ontoggle=e=>{if(e.target.isConnected)expanded=e.target.open}
  $('#read-lesson').onclick=()=>{cancelVoice();readAloud(courseText())}
  $('#today-button').onclick=()=>{
    cancelVoice();prepareFeedback();notify(current(cx).dayText);$('#day-summary').focus()
    manualReply('today',null,id)
  }
  $('#view-ledger').onclick=()=>ledgerTab='live'
  $$('[data-request]').forEach(b=>b.onclick=()=>{
    cancelVoice()
    const shift=b.dataset.request
    confirmDialog('申请调班',`将 ${id} 的 ${shift} 交给排班员处理。在排班员确认前，仍按原班表执行。`,'提交申请',()=>submit({type:'request',employee:id,shift},'#today-button'))
  })
  async function change(kind,byVoice=false) {
    if(!byVoice)prepareFeedback()
    async function apply(payload,focus){
      const ok=await submit(payload,focus,byVoice)
      if(!byVoice)manualReply(ok?'success':'failed',kind,id)
      return ok
    }
    if(kind==='train') {
      if(!$('#training').open){showLesson();notify('请先阅读课程后，再确认培训打卡。',true);if(!byVoice)manualReply('openTrain',null,id);return}
      expanded=true
      return apply({type:'train',employee:id,confirm:true},'#clock-start')
    }
    if(!p.trained){showLesson();notify('请先完成线上培训打卡，再上岗。',true);if(!byVoice)manualReply('waitTrain',null,id);return}
    const focus=kind==='start'||kind==='resume'?'#clock-pause':kind==='pause'?'#clock-resume':'#clock-start'
    const execute=()=>apply({type:kind,session:active?.id,employee:id,confirm:kind==='finish'},focus)
    if(kind==='finish'&&!byVoice) {
      const z=current(cx).timing
      confirmDialog('确认下岗',`${id} 将结束本次计时。目前净工时 <b>${hms(z.seconds)}</b>，预计 <b>¥${money(z.fen)}</b>。按确认时刻结算，休息不计费。`,'确认下岗',execute)
    } else return execute()
  }
  if($('#train')) $('#train').onclick=()=>{cancelVoice();change('train')}
  $$('[data-clock]').forEach(b=>b.onclick=()=>{cancelVoice();change(b.dataset.clock)})
  bindVoice({
    identity:id, version:s.version,
    snapshot(){
      const z=current(cx)
      return {identity:id,shifts:z.shifts,today:z.today,date:z.date,timing:z.timing,last:z.rows.past[0]}
    },
    read(kind) {
      if(kind==='today')return current(cx).dayText
      if(kind==='week') return weekText
      if(kind==='lesson') {showLesson();return courseText()}
      const z=current(cx).timing
      return `${id}，${phaseText[z.state]}，净工时 ${z.seconds} 秒，已休息 ${z.rest} 秒，预计 ${money(z.fen)} 元。`
    },
    check(kind) {
      if(kind==='train') return p.trained?'培训已经完成。':!$('#training').open?'请先说开始培训，阅读课程。':''
      if(!p.trained) return '请先完成线上培训打卡。'
      if(kind==='start')return active?'已经上岗，请勿重复操作。':''
      if(!active)return '当前没有上岗记录。'
      if(kind==='pause'&&phase(active.events)==='paused')return '已暂停计时。'
      if(kind==='resume'&&phase(active.events)==='working')return '正在计时，无需继续。'
      return ''
    },
    change
  })
}

function displayTime(ms,demo) {
  if(!demo) return beijing(ms).short
  return (ms>=86400000?'次日 ':'')+hms(Math.floor(ms/1000)%86400)
}
function statement(rec,demo) {
  const z=measure(rec.events,rec.rateFen)
  return `<div class="bill">
    <div class="bill-top">
      <div><h2>${demo?'历史示例试算':z.state==='done'?'本次应结':'进行中 · 暂估'}</h2><p>示例时薪 ¥${money(rec.rateFen)} / 小时</p></div>
      <strong id="${demo?'trial-total':'real-total'}">¥${money(z.fen)}</strong>
    </div>
    <div class="breakdown">
      <div><span>总时长</span><b>${hms(z.gross)}</b></div>
      <div><span>扣除休息</span><b>${hms(z.rest)}</b></div>
      <div><span>净工时</span><b>${hms(z.seconds)}</b></div>
    </div>
    <div class="formula">${z.seconds} 秒 × ${money(rec.rateFen)} 元 / 小时 ÷ 3600<br><b>整班合计后四舍五入到分</b></div>
    <h3>打卡时间线</h3>
    <ol class="events">${rec.events.map((e,i)=>`<li class="${e.kind}"><span class="event-time">${displayTime(e.at,demo)}</span><b>${verbs[e.kind]}</b><span>${z.spans[i]?z.spans[i].kind+' '+hms(Math.floor(z.spans[i].ms/1000))+(z.spans[i].open?'（进行中）':''):''}</span></li>`).join('')}</ol>
    ${demo?'':'<small>系统按毫秒累计，合并后取整秒。分段显示会舍去各段不足一秒的部分。</small>'}
  </div>`
}
const byTime=(label,id,value,next='',checked=false)=>`<div class="time-field">
  <label class="field" for="${id}">${label}<input type="time" step="1" required id="${id}" value="${esc(value)}"></label>
  ${next?`<label class="check"><input type="checkbox" id="${next}" aria-label="${label}在次日" ${checked?'checked':''}>次日</label>`:''}
</div>`
function sampleForm() {
  return `<form id="trial-form" class="panel trial">
    <h2>${icon('clock')}输入历史时刻</h2><p class="muted">仅供复核。此处修改不会写入现场记录。</p>
    <div class="time-pair">${byTime('上岗','t-from',sample.start)}${byTime('下岗','t-to',sample.finish,'t-next',sample.overnight)}</div>
    <div class="break-fields">${sample.breaks.map((b,i)=>`<div class="time-pair">
      ${byTime('暂停 '+(i+1),'b-from-'+i,b.start,'b-start-next-'+i,b.startNext)}
      ${byTime('继续 '+(i+1),'b-to-'+i,b.end,'b-end-next-'+i,b.endNext)}
      <button type="button" aria-label="删除休息段 ${i+1}" class="remove-row" data-del="${i}">${icon('minus')}</button></div>`).join('')}</div>
    <button type="button" class="text-button" id="add-break">${icon('add')}添加休息段</button>
    <label class="field rate">示例时薪（元）<input type="text" required id="rate" inputmode="decimal" value="${esc(sample.rate)}" maxlength="8"></label>
    <div class="form-foot"><button type="button" id="restore-times">还原示例</button><button type="submit" class="primary" id="calculate">重新试算${icon('arrow')}</button></div>
  </form>`
}
function sampleResult() {
  try {return statement(historical(sample),true)}
  catch(e){return `<p class="warning" role="alert">${esc(e.message)}</p>`}
}
let recordSelected=null
export function ledgerPage(cx) {
  const {id,state:s}=cx,{rows,active}=current(cx)
  const list=[...(active?[active]:[]),...rows.past]
  const selected=list.find(r=>r.id===recordSelected)||list[0]
  const totals=rows.past.reduce((x,r)=>x+r.fen,0)
  return `<div class="page-head">
    <div><h1>工时结算</h1><p class="sub">${icon('ledger')}按净工时核算 · 仅供演示，不发生支付</p></div>
    ${ledgerTab==='live'?employeePicker(s,id):tag('独立试算 · 不入账','pending','clock')}
  </div>
  <div class="toolbar ledger-tools"><div class="segments" role="group" aria-label="结算类型">
    <button id="live" aria-pressed="${ledgerTab==='live'}">现场记录</button>
    <button id="trial" aria-pressed="${ledgerTab==='trial'}">历史试算</button></div>
    ${ledgerTab==='live'&&rows.past.length?`<button id="export-live" class="quiet">${icon('download')}导出结算表</button>`:''}
  </div>
  ${ledgerTab==='trial'?`<div class="bill-layout">${sampleForm()}<section class="panel statement" id="result" aria-live="polite" aria-atomic="true">${sampleResult()}</section></div>`:
  `<div class="bill-layout"><section class="panel actual"><h2>${id} · 计时记录</h2>
    <p class="muted">已完成 ${rows.past.length} 次 · 合计 ¥${money(totals)}</p>
    ${list.length?`<ul class="record-list">${list.map(r=>`<li><button data-rec="${r.id}" aria-pressed="${selected.id===r.id}"><span>${beijing(r.events[0].at).full} 上岗</span><b>${r===active?'进行中':'¥'+money(r.fen)}</b></button></li>`).join('')}</ul>`:'<p class="empty">这位员工尚未计时。</p>'}
    <a href="#staff" class="button">${icon('cup')}返回工作台</a>
    </section>
    <section class="panel statement">${selected?statement(selected,false)+(selected===active?'<p>此为打开时的快照，<button id="refresh-active" class="text-button">更新暂估</button></p>':''):`<div class="empty"><h2>等待首条打卡记录</h2><p>完成上岗和下岗后，即可核对休息与结算。</p><button class="primary" id="trial-shortcut">查看历史试算${icon('arrow')}</button></div>`}</section></div>`}`
}
export function bindLedger(cx){
  const {state:s,id,render}=cx
  $('#live').onclick=()=>{ledgerTab='live';render('#live')}
  $('#trial').onclick=()=>{ledgerTab='trial';render('#trial')}
  if(ledgerTab==='live') {
    pick(cx)
    if($('#trial-shortcut'))$('#trial-shortcut').onclick=$('#trial').onclick
    if($('#refresh-active'))$('#refresh-active').onclick=()=>render('#refresh-active')
    $$('[data-rec]').forEach(b=>b.onclick=()=>{recordSelected=+b.dataset.rec;render('[data-rec="'+recordSelected+'"]')})
    if($('#export-live'))$('#export-live').onclick=()=>downloadCsv(id+'-现场结算',[
      ['虚构编号','上岗时间','下岗时间','休息秒','净秒数','时薪（元）','应结（元）','时间线'],
      ...s.records[id].past.map(r=>[id,beijing(r.events[0].at).full,beijing(r.events.at(-1).at).full,measure(r.events,r.rateFen).rest,r.seconds,money(r.rateFen),money(r.fen),r.events.map(e=>verbs[e.kind]+' '+beijing(e.at).full).join('，')])
    ])
  } else {
    function collect(){
      sample={start:$('#t-from').value,finish:$('#t-to').value,overnight:$('#t-next').checked,rate:$('#rate').value,breaks:sample.breaks.map((b,i)=>({start:$('#b-from-'+i).value,end:$('#b-to-'+i).value,startNext:$('#b-start-next-'+i).checked,endNext:$('#b-end-next-'+i).checked}))}
    }
    $('#trial-form').oninput=()=>{collect();$('#result').innerHTML='<p class="empty">输入已修改，请点击“重新试算”核对新金额。</p>'}
    $('#trial-form').onsubmit=e=>{e.preventDefault();collect();$('#result').innerHTML=sampleResult();$('#result').scrollIntoView({block:'nearest'})}
    $('#restore-times').onclick=()=>{sample=sampleDefault();render('#restore-times')}
    $('#add-break').onclick=()=>{
      collect();sample.breaks.push({start:'',end:'',startNext:false,endNext:false})
      render('#b-from-'+(sample.breaks.length-1))
    }
    $$('[data-del]').forEach(b=>b.onclick=()=>{collect();sample.breaks.splice(+b.dataset.del,1);render('#add-break')})
  }
}
