import {$,$$,icon,notify,modal,confirmDialog,focusTo} from './ui.mjs'
import {schedulePage,bindSchedule} from './scheduler.mjs'
import {staffPage,ledgerPage,bindStaff,bindLedger,tickClock,clearStaffUI} from './staff.mjs'
import {cancelVoice,voiceProtected,setupVoice,placeVoice} from './voice.mjs'
import {showLogs} from './logs.mjs'

const routes={
  schedule:{title:'排班管理',glyph:'calendar',html:schedulePage,bind:bindSchedule},
  staff:{title:'我的工作台',glyph:'cup',html:staffPage,bind:bindStaff},
  ledger:{title:'工时结算',glyph:'ledger',html:ledgerPage,bind:bindLedger}
}
function readLocal(k,def){try{return localStorage.getItem('cafe34.'+k)||def}catch{return def}}
function writeLocal(k,v){try{localStorage.setItem('cafe34.'+k,v)}catch{}}
function readId(){try{return sessionStorage.getItem('cafe34.employee')||'E04'}catch{return 'E04'}}
function setId(value){id=value;try{sessionStorage.setItem('cafe34.employee',id)}catch{}}
let state,id=readId(),offset=0,busy=false,routeName='schedule',loading=false,refreshDue=false
const now=()=>Date.now()+offset
function setPage(){
  routeName=Object.hasOwn(routes,location.hash.slice(1))?location.hash.slice(1):'schedule'
}
function setLarge(on){
  document.documentElement.classList.toggle('large',on)
  $('#large').setAttribute('aria-pressed',on)
  $('#large').title=on?'恢复标准字号':'放大文字与控件'
  writeLocal('large',on?'1':'0')
}
function pickEmployee(value) {
  setId(value)
  render('#employee')
}
function context() {return {state,id,now,render,submit,pickEmployee}}
function render(focus) {
  if(!state)return
  const route=routes[routeName], cx=context()
  $('#nav').innerHTML=Object.entries(routes).map(([key,r])=>`<a href="#${key}" ${routeName===key?'aria-current="page"':''}>${icon(r.glyph)}${r.title}</a>`).join('')
  document.title=route.title+' · 云栖咖啡'
  $('#main').innerHTML=route.html(cx)
  route.bind(cx)
  placeVoice()
  if(focus)focusTo(focus)
}
function voiceNavigate(name,employee,view) {
  if(!state || !Object.hasOwn(routes,name) || $('#modal').open || busy || !$('#network').hidden) return false
  if(employee && !state.data.employees.some(user=>user.id===employee))return false
  if(employee && employee!==id){setId(employee);clearStaffUI()}
  const switchRoute=routeName!==name
  if(switchRoute){
    history.pushState(null,'','#'+name)
    setPage()
  }
  if(switchRoute||employee||view)render()
  if(view==='audit'||view==='week')$('#tab-'+view)?.click()
  if(name==='ledger' && $('#live')?.getAttribute('aria-pressed')!=='true')$('#live')?.click()
  return true
}
function network(flag=true) {
  const n=$('#network')
  if(flag&&!n.hidden||!flag&&n.hidden)return
  if(flag&&voiceProtected())cancelVoice('连接中断，已停止语音，请先重连。')
  n.hidden=!flag
  n.innerHTML=flag?'本机服务连接中断。页面仅显示上次状态，请重新启动后核对。 <button type="button" id="retry">重试连接</button>':''
  if(flag)$('#retry').onclick=()=>load()
}
function accept(result) {
  state=result;offset=result.now-Date.now()
  if(!state.data.employees.some(p=>p.id===id))setId('E04')
  refreshDue=false;network(false)
}
async function load(announce=false) {
  if(loading||busy)return
  loading=true
  const before=state?.version
  try{
    const res=await fetch('/api/state',{cache:'no-store'})
    if(!res.ok)throw Error()
    const next=await res.json()
    if(busy||state?.version!==before)return
    const focusId=document.activeElement?.id
    accept(next)
    render(focusId&&/^[A-Za-z0-9_-]+$/.test(focusId)?'#'+focusId:null)
    if(announce)notify('已同步其他窗口的最新操作。')
  } catch {
    network()
    if(!state)$('#main').innerHTML='<p class="panel">暂时无法读取演示数据。请检查本机服务后重试。</p>'
  } finally {loading=false}
}
async function submit(payload,focus,voice=false) {
  if(busy||!state)return false
  busy=true
  if(!voice&&voiceProtected())cancelVoice()
  const version=state.version
  let stale=false
  try{
    const res=await fetch('/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,version}),signal:AbortSignal.timeout(12000)})
    const reply=await res.json()
    if(!res.ok) {
      if(reply.stale){stale=true;$('#modal').close()}
      notify(reply.error||'未能完成操作，请重试。',true)
      return false
    }
    if(payload.type==='reset'){setId('E04');clearStaffUI();cancelVoice()}
    accept(reply)
    if($('#modal').open)$('#modal').close()
    render(focus)
    const recap=['replan','shift','availability','handleRequest'].includes(payload.type)?' 已排 '+state.audit.covered+' 人次，待补 '+state.audit.missing+' 人次。':''
    notify(reply.message+recap)
    return true
  } catch{
    network()
    notify('未收到本机服务的确认。请重连后先核对记录，避免重复操作。',true)
    return false
  } finally {
    busy=false
    if(stale)load()
  }
}
async function sync(){
  if(document.hidden||busy||loading)return
  if(!state||!$('#network').hidden){await load();return}
  try{
    const res=await fetch('/api/version',{signal:AbortSignal.timeout(6000)})
    const v=await res.json()
    if(busy)return
    offset=v.now-Date.now()
    if(v.version===state.version) return
    if($('#modal').open||voiceProtected()||$('#trial-form')){
      if(!refreshDue){notify('其他窗口已更新，操作前请核对当前状态。');refreshDue=true}
      return
    }
    await load(true)
  }catch{network()}
}

$('#skip').onclick=e=>{e.preventDefault();$('#main').focus()}
$('#open-logs').onclick=()=>{
  cancelVoice()
  if(state)showLogs(state.data.employees)
  else notify('请先连接本机服务。',true)
}
$('#help').innerHTML=icon('help')
$('#help').onclick=()=>{
  cancelVoice()
  modal('使用帮助',`<div class="help-content">
    <h3>排班与核验</h3><p>编辑某位员工的可工作时间，保存后自动重排。缺口保留空岗，可点击班次调整需求。全员校验包括本周未排班的员工。</p>
    <h3>线上培训与上岗</h3><p>在“我的工作台”选择虚构编号。先阅读课程并打卡，再上岗、暂停或继续。下岗需确认。可在任意时刻演练，未连接真实机器人。</p>
    <h3>读屏、语音与键盘</h3><p>按 Tab 或 Shift + Tab 移动焦点，回车或空格操作按钮，Esc 关闭弹窗或停止语音。点击“大字”放大界面。系统读屏可按标题导航。计时不会每秒打断读屏。</p>
    <p>点击顶部“麦克风语控”或按 Alt + M，允许浏览器使用麦克风。等“正在听”后说“我的工作台”“查看今日班次”或“开始培训”。上岗、暂停、继续、下岗及培训打卡需再次说对应的确认口令。按 Esc 立即关闭收音。识别在本机完成，不保存录音。点麦克风旁的箭头可先检测音量。</p>
    <h3>显示与操作日志</h3><p>顶部的主题菜单默认跟随系统，也可固定为浅色或深色。页脚“操作日志”可按日期、操作类型、员工编号和结果筛选。导出 CSV 包含所有匹配记录。复位后仍保留日志。</p>
    <h3>计时与隐私</h3><p>按本机服务时钟计算，扣除全部休息，整次班按净秒数核算并四舍五入到分。历史试算不入账。数据保存在本机演示目录，仅限虚构编号，不提供真实员工登录或支付。</p>
    <a class="button primary" href="/guide.html" target="_blank" rel="noopener">打开一页说明${icon('arrow')}</a>
  </div>`)
}
$('#reset').onclick=()=>{
  cancelVoice()
  confirmDialog('复位演示数据','将重置本端口的虚构员工、班表、培训和工时，包含进行中的演示计时。操作日志会保留。复位后无法撤销。','确认复位',()=>submit({type:'reset',confirm:true},'#main'),true)
}
$('#large').onclick=()=>setLarge(!document.documentElement.classList.contains('large'))
setLarge(readLocal('large','0')==='1')
setPage()
setupVoice({
  navigate:voiceNavigate,
  zoom:setLarge,
  getInfo:()=>({routeName,id,version:state?.version,audit:state?.audit,ready:!!state && !busy && !$('#modal').open && $('#network').hidden})
})
window.addEventListener('hashchange',()=>{
  cancelVoice();if($('#modal').open)$('#modal').close()
  setPage();render('#main');window.scrollTo(0,0)
  if(refreshDue)sync()
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&voiceProtected())cancelVoice('已停止语音并取消未确认的操作。')
})
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
window.addEventListener('online',()=>sync())
await load()
setInterval(()=>{if(state&&routeName==='staff'&&!document.hidden)tickClock(context())},500)
setInterval(sync,3500)

