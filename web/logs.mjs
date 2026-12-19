import {$,beijing,esc,icon,modal,opt,tag} from './ui.mjs'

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

export function showLogs(employees) {
  const dialog = modal('操作日志',`
    <div class="log-filters">
      <label class="field">员工编号<select id="log-employee">
        <option value="">全部员工</option>${employees.map(p=>opt(p.id,p.id)).join('')}
      </select></label>
      <label class="field">操作结果<select id="log-outcome">
        <option value="">全部结果</option><option value="ok">成功</option><option value="rejected">已拒绝</option>
      </select></label>
      <button id="log-refresh" type="button">${icon('refresh')}刷新</button>
    </div>
    <p class="muted">按北京时间倒序显示。复位演示数据会保留日志。</p>
    <ol id="log-list" aria-label="操作记录"></ol>
    <div class="log-end"><span class="muted" id="log-status" role="status"></span>
      <button type="button" id="log-more" hidden>加载更早的记录</button>
    </div>`)
  const list = $('#log-list'), status = $('#log-status'), more = $('#log-more')
  const employee = $('#log-employee'), outcome = $('#log-outcome')
  let request, cursor
  async function load(append = false) {
    request?.abort()
    request = new AbortController()
    const {signal} = request
    const params = new URLSearchParams({limit:'20'})
    if (employee.value) params.set('employee',employee.value)
    if (outcome.value) params.set('outcome',outcome.value)
    if (append) params.set('before',cursor)
    else {
      list.replaceChildren()
      more.hidden = true
    }
    more.disabled = true
    status.textContent = '正在读取日志…'
    try {
      const res = await fetch('/api/logs?'+params,{signal:AbortSignal.any([signal,AbortSignal.timeout(7000)])})
      if (!res.ok) throw Error()
      const {items,nextBefore} = await res.json()
      if (signal.aborted) return
      const count = list.children.length
      list.insertAdjacentHTML('beforeend',items.map(entry).join(''))
      cursor = nextBefore
      more.hidden = !cursor
      status.textContent = list.children.length ? '已显示 '+list.children.length+' 条记录' : '没有符合条件的操作记录。'
      if (append && items.length) {
        const first = list.children[count]
        first.tabIndex = -1
        first.focus()
      }
    } catch {
      if (!signal.aborted) status.textContent = '读取失败，请检查本机服务后重试。'
    } finally {
      if (!signal.aborted) more.disabled = false
    }
  }
  dialog.addEventListener('close',()=>request?.abort(),{once:true})
  employee.onchange = outcome.onchange = $('#log-refresh').onclick = () => load()
  more.onclick = () => load(true)
  load()
}
