import {$,beijing,esc,icon,modal,opt,tag} from './ui.mjs'
import {logActions} from './core/log-actions.mjs'

function entry(row) {
  const status = row.outcome === 'ok' ? tag('成功','ok','check') : tag('已拒绝','pending','alert')
  const subject = [row.employee,row.shift].filter(Boolean).map(esc).join(' · ')
  return `<li>
    <div class="log-heading"><strong>${esc(row.action)}</strong>${status}
      <time datetime="${new Date(row.at).toISOString()}">${beijing(row.at).full}</time>
    </div>
    <p>${esc(row.message)}</p>
    <div class="muted">${subject ? subject+'　' : ''}记录 #${esc(row.id)} · 数据版本 ${esc(row.version)}</div>
  </li>`
}

const today=()=>beijing(Date.now()).full.slice(0,10)
const dateField=(key,label)=>`<label class="field">${label}<input id="log-${key}" name="${key}" type="date" min="0001-01-01" max="9999-12-31" aria-describedby="log-dates"></label>`

export function showLogs(employees) {
  const dialog = modal('操作日志',`
    <div class="log-notes" id="log-dates">按北京时间显示，含起止当天。复位后保留日志。</div>
    <details class="log-search">
      <summary>筛选记录<span id="log-applied"></span></summary>
      <form id="log-filters" novalidate>
        <label class="field">员工编号<select id="log-employee" name="employee">
          <option value="">全部员工</option>${employees.map(p=>opt(p.id,p.id)).join('')}
        </select></label>
        <label class="field">操作类型<select id="log-action" name="action">
          <option value="">全部操作</option>${Object.entries(logActions).map(([key,label])=>opt(key,label)).join('')}
        </select></label>
        <label class="field">操作结果<select id="log-outcome" name="outcome">
          <option value="">全部结果</option><option value="ok">成功</option><option value="rejected">已拒绝</option>
        </select></label>
        ${dateField('from','开始日期')}${dateField('to','结束日期')}
        <div class="log-shortcuts">
          <button type="button" id="log-today">今天</button>
          <button type="button" id="log-clear" class="text-button">清除筛选</button>
        </div>
      </form>
      <p id="log-invalid" role="alert" hidden></p>
    </details>
    <div class="log-toolbar">
      <p class="muted" id="log-status" role="status" aria-atomic="true"></p>
      <div class="log-actions">
        <button id="log-refresh" type="button">${icon('refresh')}刷新</button>
        <button id="log-export" type="button" class="primary" disabled>${icon('download')}导出 CSV</button>
      </div>
    </div>
    <ol id="log-list" aria-label="操作记录"></ol>
    <button type="button" id="log-more" hidden>加载更早的记录</button>`)
  const list=$('#log-list'), status=$('#log-status'), more=$('#log-more'), form=$('#log-filters')
  const invalid=$('#log-invalid'), download=$('#log-export'), applied=$('#log-applied')
  const {from,to}=form.elements
  const search=$('.log-search')
  // On small screens keep the newest records in view when opening the log.
  search.open=dialog.clientWidth>=32*parseFloat(getComputedStyle(dialog).fontSize)&&innerHeight>=620
  let request, exportRequest, cursor, filters

  function readFilters() {
    const values=new URLSearchParams()
    for(const [key,value] of new FormData(form))if(value)values.set(key,value)
    applied.textContent=values.size ? ' · 已选 '+values.size+' 项' : ''
    const badDate=!from.validity.valid||!to.validity.valid
    const reversed=from.value&&to.value&&from.value>to.value
    invalid.textContent=badDate?'请填写完整有效的日期。':reversed?'开始日期不能晚于结束日期。':''
    invalid.hidden=!invalid.textContent
    for(const field of [from,to]){
      if(reversed||!field.validity.valid)field.setAttribute('aria-invalid','true')
      else field.removeAttribute('aria-invalid')
    }
    return invalid.hidden?values:null
  }

  async function load(append=false) {
    request?.abort()
    exportRequest?.abort()
    download.disabled=more.disabled=true
    if (!append) {
      list.replaceChildren()
      more.hidden=true
      filters=readFilters()
      if(!filters){
        status.textContent='请检查筛选日期。'
        return
      }
    }
    request=new AbortController()
    const {signal}=request
    const params=new URLSearchParams(filters)
    if(append)params.set('before',cursor)
    params.set('limit','20')
    status.textContent='正在读取日志…'
    try {
      const res=await fetch('/api/logs?'+params,{signal:AbortSignal.any([signal,AbortSignal.timeout(7000)])})
      if (!res.ok) throw Error()
      const {items,nextBefore}=await res.json()
      if (signal.aborted) return
      const count=list.children.length
      list.insertAdjacentHTML('beforeend',items.map(entry).join(''))
      cursor=nextBefore
      more.hidden=!cursor
      status.textContent=list.children.length
        ? '已显示 '+list.children.length+' 条记录'+(cursor?'，导出包含全部匹配记录。':'。')
        : '没有符合条件的操作记录。'
      if(append&&items.length) {
        const first=list.children[count]
        first.tabIndex=-1
        first.focus()
        first.scrollIntoView({block:'nearest'})
      }
    } catch {
      if(!signal.aborted)status.textContent='读取失败，请检查本机服务后重试。'
    } finally {
      if(!signal.aborted){
        more.disabled=false
        download.disabled=!list.children.length
      }
    }
  }

  async function exportAll() {
    exportRequest=new AbortController()
    const {signal}=exportRequest
    download.disabled=more.disabled=true
    status.textContent='正在导出全部匹配记录…'
    try {
      const res=await fetch('/api/logs.csv?'+filters,{signal})
      if(!res.ok)throw Error()
      const file=await res.blob()
      if(signal.aborted)return
      const link=document.createElement('a')
      link.href=URL.createObjectURL(file)
      link.download='云栖咖啡_操作日志_'+today()+'.csv'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),30000)
      status.textContent='已生成全部匹配记录的 CSV，请查看浏览器下载。'
    } catch {
      if(!signal.aborted)status.textContent='导出失败，请检查本机服务后重试。'
    } finally {
      if(!signal.aborted)download.disabled=more.disabled=false
    }
  }
  dialog.addEventListener('close',()=>{request?.abort();exportRequest?.abort()},{once:true})
  form.onchange=$('#log-refresh').onclick=()=>load()
  form.onsubmit=event=>{event.preventDefault();load()}
  $('#log-today').onclick=()=>{from.value=to.value=today();load()}
  $('#log-clear').onclick=()=>{form.reset();load()}
  more.onclick=()=>load(true)
  download.onclick=exportAll
  load()
}
