import assert from 'node:assert/strict'
import {openBrowser} from './browser.mjs'
import {base,pilot,state} from './service.mjs'

async function expectTheme(page,theme){
  await page.waitForSelector('html[data-theme="'+theme+'"]',{state:'attached'})
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).colorScheme),theme)
}

await pilot(async()=>{
  const browser=await openBrowser()
  try{
    const context=await browser.newContext({locale:'zh-CN'})
    context.setDefaultTimeout(5000)
    const p=await context.newPage()
    await p.goto(base)
    await p.waitForSelector('h1')
    const before=(await state()).version
    const picker=p.locator('select#theme')
    assert.equal(await picker.inputValue(),'system')
    for(const colorScheme of ['light','dark']){
      await p.emulateMedia({colorScheme})
      await expectTheme(p,colorScheme)
    }
    await picker.selectOption('light')
    await expectTheme(p,'light')
    await p.reload()
    await p.waitForSelector('h1')
    assert.equal(await picker.inputValue(),'light')
    assert.equal(await p.evaluate(()=>localStorage.getItem('cafe34.theme')),'light')
    await expectTheme(p,'light')
    await p.emulateMedia({colorScheme:'light'})
    await picker.selectOption('dark')
    await expectTheme(p,'dark')

    const guide=await context.newPage()
    guide.setDefaultTimeout(5000)
    await guide.emulateMedia({colorScheme:'light'})
    await guide.goto(base+'/guide.html')
    await expectTheme(guide,'dark')
    await guide.emulateMedia({media:'print'})
    assert.equal(await guide.evaluate(()=>getComputedStyle(document.documentElement).colorScheme),'light')
    await guide.emulateMedia({media:'screen'})
    await expectTheme(guide,'dark')

    const second=await context.newPage()
    await second.goto(base+'/#staff')
    await second.waitForSelector('#employee')
    await p.click('#large')
    await second.waitForSelector('html.large #large[aria-pressed=true]')
    await guide.waitForSelector('html.large')
    await guide.setViewportSize({width:320,height:700})
    assert(await guide.evaluate(()=>parseFloat(getComputedStyle(document.body).fontSize)>18&&document.documentElement.scrollWidth<=innerWidth))
    await guide.emulateMedia({media:'print'})
    assert(await guide.evaluate(()=>parseFloat(getComputedStyle(document.body).fontSize)<15&&getComputedStyle(document.documentElement).colorScheme==='light'))
    await guide.emulateMedia({media:'screen'})
    await second.reload()
    await second.waitForSelector('html.large #large[aria-pressed=true]')
    await second.click('#large')
    await p.waitForSelector('html:not(.large) #large[aria-pressed=false]')
    await second.close()
    for(const width of [320,375,390,520,720]){
      await p.setViewportSize({width,height:840})
      for(const large of [false,true]){
        assert.equal(await p.getAttribute('#large','aria-pressed'),String(large))
        const box=await picker.boundingBox()
        assert(box&&box.width>0&&box.height>0&&box.x>=0&&box.x+box.width<=width+1,'主题选择器超出视口 '+width)
        assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'横向溢出 '+width+' 大字 '+large)
        const wrapped=await p.locator('nav a,#mic-toggle,#large,#edit,#replan,.segments button').evaluateAll(items=>items.filter(el=>{
          const range=document.createRange()
          return [...el.childNodes].some(node=>{
            if(node.nodeType!==Node.TEXT_NODE||!node.textContent.trim())return false
            range.selectNodeContents(node)
            return range.getClientRects().length>1
          })
        }).map(el=>el.innerText))
        assert.deepEqual(wrapped,[],'按钮换行 '+width+' 大字 '+large)
        await p.click('#large')
      }
    }
    await p.setViewportSize({width:320,height:700})
    await p.click('#large')
    await p.focus('#large')
    await p.keyboard.press('Tab')
    assert(await picker.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'))
    await p.click('#mic-options')
    await p.waitForSelector('#mic-details[open] .feedback-choices select')
    assert(await p.locator('.feedback-choices select').evaluateAll(items=>
      items.every(el=>el.offsetHeight<=4*parseFloat(getComputedStyle(el).fontSize))
    ),'播报设置下拉框高度异常')
    await p.click('#large')
    await picker.selectOption('system')
    await expectTheme(p,'light')
    await expectTheme(guide,'light')
    await p.emulateMedia({colorScheme:'dark'})
    await expectTheme(p,'dark')
    assert.equal((await state()).version,before)
    console.log('主题跟随系统、手动覆盖与刷新、说明页同步、打印、大字同步、窄屏、焦点和语音设置检查通过，演示数据未变。')
  }finally{await browser.close()}
})
