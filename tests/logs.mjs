import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {openBrowser,openPage} from './browser.mjs'
import {command,pilot,post,state,base} from './service.mjs'

await pilot(async()=>{
  const browser=await openBrowser()
  try {
    const employee='E04'
    for (let i=0;i<21;i++) {
      const denied=await post({type:'start',version:1,employee})
      assert.equal(denied.status,422)
    }
    await command({type:'train',employee,confirm:true})
    const page=await openPage(browser,'#staff',375,760)
    const list=page.locator('#log-list li')
    const count=async n=>{
      await page.waitForFunction(n=>document.querySelectorAll('#log-list li').length===n,n)
    }
    await page.selectOption('#theme','dark')
    await page.click('#open-logs')
    await page.locator('.log-search:not([open]) summary').click()
    await count(20)
    assert.match(await list.first().innerText(),/培训打卡/)
    await page.click('#log-more')
    await count(23)
    assert.match(await list.last().innerText(),/服务启动/)
    assert(await page.isHidden('#log-more'))
    await page.selectOption('#log-employee',employee)
    await count(20)
    await page.selectOption('#log-outcome','ok')
    await count(1)
    assert.match(await list.first().innerText(),/E04/)
    await page.selectOption('#log-outcome','rejected')
    await count(20)
    await page.click('#log-today')
    await page.selectOption('#log-action','start')
    await count(20)
    const exported=page.waitForEvent('download')
    await page.click('#log-export')
    const file=await exported
    assert.match(file.suggestedFilename(),/^云栖咖啡_操作日志_\d{4}-\d{2}-\d{2}\.csv$/)
    const lines=(await readFile(await file.path(),'utf8')).trimEnd().split('\r\n')
    assert.match(lines[0],/^\uFEFF"记录编号"/)
    assert.equal(lines.length,22)
    assert(lines.slice(1).every(row=>row.includes('"上岗","E04","","已拒绝"')))
    await file.delete()
    await page.click('#log-more')
    await count(21)
    assert((await list.allInnerTexts()).every(row=>row.includes('已拒绝')&&row.includes('E04')))
    await page.fill('#log-from','2099-01-02')
    await page.fill('#log-to','2099-01-01')
    await page.waitForSelector('#log-invalid:visible')
    assert(await page.isDisabled('#log-export'))
    assert.equal(await list.count(),0)
    await page.click('#log-clear')
    await count(20)
    for (const id of ['action','outcome','employee','from','to']) assert.equal(await page.inputValue('#log-'+id),'')
    await page.selectOption('#log-action','train')
    await count(1)
    assert.match(await list.first().innerText(),/培训打卡/)
    await page.selectOption('#log-action','')
    await page.selectOption('#log-employee','E02')
    await page.waitForSelector('#log-list:empty',{state:'attached'})
    await page.waitForFunction(()=>document.querySelector('#log-status').textContent.includes('没有符合'))
    await page.selectOption('#log-outcome','')
    await page.selectOption('#log-employee','')
    await count(20)
    await command({type:'reset',confirm:true})
    await page.click('#log-refresh')
    await count(20)
    assert.match(await list.first().innerText(),/复位演示数据/)
    assert.match(await list.nth(1).innerText(),/培训打卡/)
    for(const theme of ['dark','light']){
      for(const large of [false,true]){
        await page.keyboard.press('Escape')
        await page.waitForSelector('dialog',{state:'hidden'})
        if(large!==(await page.getAttribute('#large','aria-pressed')==='true'))await page.click('#large')
        await page.selectOption('#theme',theme)
        await page.setViewportSize({width:320,height:760})
        await page.click('#open-logs')
        await count(20)
        assert(!await page.isVisible('#log-action'))
        await page.click('.log-search summary')
        await page.click('#log-today')
        await count(20)
        for(const width of [320,390,520,720,1280]){
          await page.setViewportSize({width,height:760})
          assert(await page.evaluate(()=>{
            const dialog=document.querySelector('dialog')
            return dialog.scrollWidth<=dialog.clientWidth+1&&[...dialog.querySelectorAll('button,input,select')].every(el=>el.scrollWidth<=el.clientWidth+2)
          }),'日志窗口或控件横向溢出 '+[theme,large,width])
        }
      }
    }
    await page.keyboard.press('Escape')
    await page.waitForSelector('dialog',{state:'hidden'})
    assert.equal((await state()).version,3)
    assert.equal((await fetch(base+'/api/logs?limit=0')).status,400)
    assert.equal((await fetch(base+'/api/logs',{headers:{Origin:'http://localhost:9999'}})).status,403)
    assert.equal((await fetch(base+'/api/logs.csv?limit=1')).status,400)
    assert.equal((await fetch(base+'/api/logs.csv',{headers:{Origin:'http://localhost:9999'}})).status,403)
    console.log('日志组合筛选、日期校验、跨页 CSV 下载、分页、空结果、刷新、复位保留、窄屏及接口边界均通过。')
  } finally {await browser.close()}
})
