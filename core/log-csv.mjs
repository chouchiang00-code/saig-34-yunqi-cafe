// Quote every field, including embedded quotes and line breaks. Guard against spreadsheet formulas.
function cell(value) {
  const text=String(value??'')
  const prefix=/^\s*[=+@-]/.test(text) ? "'" : ''
  return '"'+prefix+text.replaceAll('"','""')+'"'
}
function line(values){return values.map(cell).join(',')+'\r\n'}
function row(item) {
  const time=new Date(item.at+8*3600000).toISOString().slice(0,19).replace('T',' ')
  return line([item.id,time,item.action,item.employee,item.shift,
    item.outcome==='ok'?'成功':'已拒绝',item.message,item.version])
}

// Validate before sending headers. New records inserted during export have higher IDs
// than the first batch and cannot displace older rows from the export.
export function logCsv(database,filters) {
  if(filters.has('limit')||filters.has('before'))throw new RangeError('导出全部筛选结果时不支持分页参数。')
  const params=new URLSearchParams(filters)
  params.set('limit','100')
  const first=database.logs(params)
  return (async function*(){
    yield '\uFEFF'+line(['记录编号','时间（北京时间）','操作类型','员工编号','班次','操作结果','说明','数据版本'])
    let page=first
    for(;;){
      yield page.items.map(row).join('')
      if(!page.nextBefore)break
      params.set('before',String(page.nextBefore))
      page=database.logs(params)
    }
  })()
}
