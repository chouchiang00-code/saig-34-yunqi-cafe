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

    for(const width of [320,390,720]){
      await p.setViewportSize({width,height:840})
      for(const large of [false,true]){
        const box=await picker.boundingBox()
        assert(box&&box.width>0&&box.height>0&&box.x>=0&&box.x+box.width<=width+1,'主题选择器超出视口 '+width)
        assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'横向溢出 '+width+' 大字 '+large)
        await p.click('#large')
      }
    }
    await picker.selectOption('system')
    await expectTheme(p,'light')
    await expectTheme(guide,'light')
    await p.emulateMedia({colorScheme:'dark'})
    await expectTheme(p,'dark')
    assert.equal((await state()).version,before)
    console.log('主题跟随系统、手动覆盖与刷新、说明页同步、打印、窄屏和大字检查通过，演示数据未变。')
  }finally{await browser.close()}
})
