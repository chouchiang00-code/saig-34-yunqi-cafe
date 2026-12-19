import {openBrowser,openPage} from './browser.mjs'
import {pilot,evidence,reset} from './service.mjs'
import assert from 'node:assert/strict'
const results=[]
async function checkTheme(browser,theme){
  const p=await openPage(browser)
  try{
    await p.selectOption('#theme',theme)
    async function scan(name){
      assert.equal(await p.getAttribute('html','data-theme'),theme,name)
      const record=await p.evaluate(()=>{
        const channels=css=>css.match(/[\d.]+/g)?.map(Number)||[]
        const merge=(top,bottom)=>bottom.map((c,i)=>c*(1-(top[3]??1))+top[i]*(top[3]??1))
        const lum=rgb=>rgb.slice(0,3).map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).reduce((n,c,i)=>n+c*[.2126,.7152,.0722][i],0)
        const all=[], failures=[]
        const walker=document.createTreeWalker(document.querySelector('dialog[open]')||document.body,NodeFilter.SHOW_TEXT)
        while(walker.nextNode()){
          const t=walker.currentNode, el=t.parentElement, name=t.nodeValue.trim().slice(0,32)
          if(!name||!el||el.closest('svg,script,style,noscript,option,.sr,[hidden],button:disabled'))continue
          const r=document.createRange();r.selectNodeContents(t)
          if(!r.getClientRects().length||!el.checkVisibility())continue
          const cs=getComputedStyle(el)
          const layers=[]
          for(let parent=el;parent;parent=parent.parentElement){
            const rules=getComputedStyle(parent)
            const rgba=channels(rules.backgroundColor)
            if(rgba.length<3)continue
            layers.unshift(rgba)
            if(rgba.length===3||rgba[3]===1)break
          }
          const bg=layers.reduce((under,top)=>merge(top,under),[255,255,255])
          const fg=merge(channels(cs.color),bg)
          const l=[lum(fg),lum(bg)].sort((a,b)=>b-a)
          const contrast=Number(((l[0]+.05)/(l[1]+.05)).toFixed(2))
          const pt=parseFloat(cs.fontSize)
          const threshold=(pt>=24||pt>=18.67&&Number(cs.fontWeight)>=700)?3:4.5
          const row={name,fg,bg,contrast,threshold}
          all.push(row)
          if(contrast<threshold)failures.push(row)
        }
        return {visibleTextNodes:all.length,lowest:all.sort((a,b)=>a.contrast-b.contrast)[0],failures}
      })
      assert(record.visibleTextNodes>0,name)
      results.push({theme,name,...record})
      console.log(theme,name,record.visibleTextNodes,record.lowest?.contrast,record.failures.slice(0,3))
    }
    await scan('周班表')
    await p.click('#edit')
    await scan('可用时段弹窗')
    await p.fill('#rows [data-day="5"] .to','12:30')
    await p.click('#save-edit')
    await p.waitForSelector('#modal-msg:not(:empty)')
    await scan('时段错误提示')
    await p.fill('#rows [data-day="5"] .to','18:59')
    await p.click('#save-edit')
    await p.waitForSelector('.warning')
    await scan('待补岗')
    await p.click('#open-logs')
    await p.waitForSelector('#log-list li')
    await scan('操作日志')
    await p.click('#close')
    await p.click('#tab-audit')
    await scan('全员核验')
    await p.click('nav a[href="#staff"]')
    await p.waitForSelector('#voice-start')
    await scan('员工工作台')
    await p.click('#mic-options')
    await p.waitForSelector('#mic-details[open]')
    await scan('语音设置与口令')
    await p.click('#large')
    await p.setViewportSize({width:720,height:480})
    await scan('大字与窄屏')
    await p.click('nav a[href="#ledger"]')
    await p.click('#trial')
    await scan('历史试算')
    await p.goto(new URL('/guide.html',p.url()).href)
    await scan('一页说明')
  }finally{await p.close()}
}

await pilot(async()=>{
  const browser=await openBrowser()
  try{
    await checkTheme(browser,'light')
    await reset()
    await checkTheme(browser,'dark')
    evidence('07_可见文字对比度.json',{date:new Date().toISOString(),scope:'浏览器样式计算的可见文本及其纯色背景。抽查不覆盖图形、页面控件内部文字、系统焦点指示和运行中全部状态。',results})
    assert.equal(results.flatMap(r=>r.failures).length,0)
  }finally{await browser.close()}
})
