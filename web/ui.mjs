export const $ = (q,el=document)=>el.querySelector(q)
export const $$ = (q,el=document)=>Array.from(el.querySelectorAll(q))
export const esc=v=>String(v??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]))
const paths={
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 14h1m5 0h2m-8 3h1"/>',
  cup:'<path d="M4 9h14v4a6 6 0 0 1-6 6h-2a6 6 0 0 1-6-6zM18 10h1q5 0 1 5h-2M3 22h16M8 3q-2 2 0 3m5-3q-2 2 0 3"/>',
  ledger:'<path d="M5 3h14v18l-3-2-4 2-4-2-3 2ZM9 8h6m-6 4h6m-6 4h3"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4.5 2.6Q12 12 12 14m0 3h.01"/>',
  users:'<circle cx="9" cy="8" r="4"/><path d="M2 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M16 4a4 4 0 0 1 0 8m2 2a5 5 0 0 1 4 5v1"/>',
  user:'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/>',
  edit:'<path d="M14 5 4 15l-1 6 6-1L19 10zm0 0 3-3 5 5-3 3M4 15l5 5M12 21h9"/>',
  refresh:'<path d="M21 11a9 9 0 1 0-2 7M21 4v7h-7"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  check:'<path d="M4 12l5 5L20 6" stroke-width="2.6"/>',
  shield:'<path d="M12 2q5 3 8 3v7q0 6-8 10-8-4-8-10V5q3 0 8-3Z"/><path d="m8 12 3 3 5-6"/>',
  close:'<path d="M5 5l14 14M5 19 19 5"/>',
  add:'<path d="M12 4v16M4 12h16"/>',
  minus:'<path d="M4 12h16"/>',
  alert:'<path d="M11 4 2 19q0 1 2 1h16q2 0 2-1L13 4q-1-2-2 0ZM12 9v4m0 3h.01"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  sunrise:'<path d="M2 17h20M5 21h14M6 17a6 6 0 0 1 12 0M12 2v6m-3-3 3-3 3 3M4 9l2 2m12 0 2-2"/>',
  sun:'<circle cx="12" cy="12" r="5"/><path d="M12 2v2m0 16v2M4 12H2m20 0h-2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon:'<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11ZM16 4v5m-2.5-2.5h5M20 10v2m-1-1h2"/>',
  arrow:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
  mic:'<rect x="8" y="2" width="8" height="13" rx="4"/><path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-4 0h8"/>',
  book:'<path d="M12 6q-5-3-10-1v14q5-2 10 1 5-3 10-1V5q-5-2-10 1zm0 0v14"/>',
  play:'<path d="m7 4 13 8-13 8Z" fill="currentColor"/>',
  stop:'<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>',
  pause:'<path d="M8 5v14m8-14v14" stroke-width="4"/>',
  switch:'<path d="M3 7h18l-4-4m4 14H3l4 4"/>',
  audio:'<path d="M4 9h4l5-5v16l-5-5H4Zm12 0q3 3 0 6m3-9q6 6 0 12"/>',
  key:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M9 15h6"/>'
}
export const icon=(key)=>'<svg class="icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+(paths[key]||'')+'</svg>'
export const opt=(value,title,current)=>'<option value="'+esc(value)+'"'+(String(value)===String(current)?' selected':'')+'>'+esc(title)+'</option>'
export const tag=(text,mode='ok',ic='')=>'<span class="tag '+mode+'">'+(ic?icon(ic):'')+esc(text)+'</span>'
export function peopleSelect(data,current) {
  return data.employees.map(p=>opt(p.id,p.id+' · '+(p.trained?'已培训':'待培训'),current)).join('')
}
export function beijing(ms) {
  const d=new Date(ms+8*3600000)
  const day=d.getUTCDay()||7
  const full=d.toISOString().slice(0,19).replace('T',' ')
  const md=x=>(x.getUTCMonth()+1)+' 月 '+x.getUTCDate()+' 日'
  const dates=Array.from({length:7},(_,i)=>new Date(d.valueOf()+(i-day+1)*86400000))
  return {day,full,short:full.slice(5),md:md(d),dates,week:md(dates[0])+' 至 '+md(dates[6])}
}
export function downloadCsv(name,rows) {
  const content=rows.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')
  const url=URL.createObjectURL(new Blob(['\uFEFF',content],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download=name+'.csv';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),2000)
}
const timers=new WeakMap()
export function notify(text,error=false) {
  const box=$('#modal').open?$('#modal-msg'):$(error?'#errors':'#toast')
  if (!box) return
  if(!$('#modal').open)$(error?'#toast':'#errors').textContent=''
  clearTimeout(timers.get(box));box.textContent=text
  timers.set(box,setTimeout(()=>box.textContent='',error?10000:5000))
}
export function modal(title,body) {
  const el=$('#modal')
  el.innerHTML='<div class="modal-head"><h2 id="modal-title">'+esc(title)+'</h2><button id="close" aria-label="关闭对话框">'+icon('close')+'</button></div><div id="modal-msg" role="alert"></div><div class="modal-body">'+body+'</div>'
  $('#close').onclick=()=>el.close()
  if(!el.open) el.showModal()
  el.scrollTop=0
  return el
}
export function confirmDialog(title,detail,label,onYes,danger=false) {
  const el=modal(title,'<p>'+detail+'</p><div class="button-row end"><button type="button" id="cancel" autofocus>取消</button><button type="button" id="confirm" class="'+(danger?'danger':'primary')+'">'+esc(label)+'</button></div>')
  $('#cancel').onclick=()=>el.close()
  $('#confirm').onclick=onYes
  $('#cancel').focus()
}
export function focusTo(q) {
  const target=$(q)
  if(!target)return
  target.focus({preventScroll:true})
  const rect=target.getBoundingClientRect()
  if(rect.top<8||rect.bottom>innerHeight-8)target.scrollIntoView({block:'nearest'})
}

