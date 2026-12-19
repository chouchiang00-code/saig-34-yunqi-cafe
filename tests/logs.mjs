import assert from 'node:assert/strict'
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
    await page.click('#log-more')
    await count(21)
    assert((await list.allInnerTexts()).every(row=>row.includes('已拒绝')&&row.includes('E04')))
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
    for(const width of [320,390,720,1280]){
      await page.setViewportSize({width,height:760})
      assert(await page.evaluate(()=>{
        const dialog=document.querySelector('dialog')
        return dialog.scrollWidth<=dialog.clientWidth+1
      }),'日志窗口横向溢出 '+width)
    }
    await page.keyboard.press('Escape')
    await page.waitForSelector('dialog',{state:'hidden'})
    assert.equal((await state()).version,3)
    assert.equal((await fetch(base+'/api/logs?limit=0')).status,400)
    assert.equal((await fetch(base+'/api/logs',{headers:{Origin:'http://localhost:9999'}})).status,403)
    console.log('日志按员工和结果筛选、分页、空结果、刷新、复位保留、窄屏及接口边界均通过。')
  } finally {await browser.close()}
})
