// Integration test, NO real microphone. A WAV file containing only offline
// synthesised phrases enters through Chromium's virtual audio capture device.
// getUserMedia, AudioWorklet, application, recognizer and database are unmodified.
import {openBrowser,openPage,delay} from './browser.mjs'
import {pilot,base,state,evidence} from './service.mjs'
import {spawnSync} from 'node:child_process'
import {writeFileSync,mkdtempSync,unlinkSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'

const routes=[
  ['查看缺口','gaps'],['全员校验','audit'],['选择员工一号','employee-E01'],['查看今日班次','today'],
  ['选择员工四号','employee-E04'],['查看本周班次','week'],['开始培训','lesson'],
  ['培训打卡','train'],['确认打卡','confirm-train'],['上岗','start'],['确认上岗','confirm-start'],
  ['暂停','pause'],['确认暂停','confirm-pause'],['查看工时','time'],['放大文字','large'],
  ['恢复字号','normal'],['继续','resume'],['确认继续','confirm-resume'],
  ['下岗','finish'],['确认下岗','confirm-finish']
]
function wave(fixture,steps){
  const clips=[Buffer.alloc(16000)]
  for(const [phrase] of steps){
    const clip=Buffer.from(fixture[phrase],'base64')
    clips.push(clip,Buffer.alloc(70400))
  }
  const pcm=Buffer.concat(clips),h=Buffer.alloc(44)
  h.write('RIFF');h.writeUInt32LE(36+pcm.length,4);h.write('WAVEfmt ',8)
  h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22)
  h.writeUInt32LE(16000,24);h.writeUInt32LE(32000,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34)
  h.write('data',36);h.writeUInt32LE(pcm.length,40)
  return Buffer.concat([h,pcm])
}
await pilot(async()=>{
  const synth=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File','tests/synthetic.ps1'],{encoding:'utf8',maxBuffer:16*1024*1024,windowsHide:true})
  if(synth.status)throw Error(synth.stderr)
  const fixture=JSON.parse(synth.stdout.replace(/^\uFEFF/,''))
  const folder=mkdtempSync(join(tmpdir(),'cafe-virtual-')), wav=join(folder,'huihui.wav')
  const buf=wave(fixture,routes)
  writeFileSync(wav,buf)
  const record={date:new Date().toISOString(),mode:'Chromium 虚拟输入设备，微软慧慧本机合成普通话 WAV。固定间距收音，关闭自动播报，仅测试连续识别。页面原生 getUserMedia、音频处理与本机双引擎。非真人或物理麦克风测试。',duration:(buf.length-44)/32000,expected:routes,observed:[],errors:[]}
  let browser
  try{
    browser=await openBrowser({args:['--disable-audio-output','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+wav+'%noloop']})
    record.browser=browser.version()
    const p=await openPage(browser)
    await p.context().grantPermissions(['microphone'],{origin:base})
    p.on('pageerror',err=>record.errors.push(err.message))
    await p.waitForFunction(()=>!document.querySelector('#voice-start').disabled)
    // The fixed-gap capture measures ASR throughput. Spoken turn taking has
    // its own playback-aware test in feedback-flow.mjs.
    await p.click('nav a[href="#staff"]')
    assert(await p.isChecked('#voice-speak'))
    await p.uncheck('#voice-speak')
    await p.click('nav a[href="#schedule"]')
    let t0=Date.now()
    p.on('response',async response=>{
      if(response.url()!==base+'/api/speech')return
      const answer=await response.json()
      const at=Date.now()-t0
      await delay(220)
      try{
        const view=await p.evaluate(()=>({route:location.hash||'#schedule',id:document.querySelector('#employee')?.value,phase:document.querySelector('#phase')?.textContent,feedback:document.querySelector('#voice-note').textContent,large:document.documentElement.classList.contains('large'),audit:document.querySelectorAll('.audit-list tbody tr').length}))
        const v=await state()
        record.observed.push({at,...answer,...view,version:v.version})
        console.log(at,answer.token,view.route,view.id||'-',v.version,view.feedback.slice(0,38))
      }catch(e){record.errors.push(e.message)}
    })
    await p.keyboard.press('Alt+m')
    await p.waitForFunction(()=>document.querySelector('#mic-state').textContent.includes('正在听'))
    record.virtualSource=await p.evaluate(async()=> (await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput').some(d=>/fake/i.test(d.label)))
    await p.waitForFunction(()=>document.querySelector('#mic-toggle').getAttribute('aria-pressed')==='false',null,{timeout:94200})
    await delay(500)
    record.durationMs=Date.now()-t0
    const result=await state()
    record.finished=result.records.E04?.past?.[0]?.events.map(x=>x.kind)
    record.lastFeedback=await p.locator('#voice-note').innerText()
    assert.deepEqual(record.observed.map(x=>x.token),routes.map(x=>x[1]))
    assert.equal(record.observed[1].audit,20)
    assert.equal(record.observed[2].id,'E01')
    assert.equal(record.observed[4].id,'E04')
    assert.equal(record.observed[14].large,true);assert.equal(record.observed[15].large,false)
    assert.deepEqual(record.finished,['start','pause','resume','finish'])
    assert.equal(result.version,6)
    assert.equal(result.records.E04.past.length,1)
    assert.equal(record.errors.length,0)
    assert.ok(record.durationMs<90000)
    record.status='通过'
  }finally{
    await browser?.close()
    unlinkSync(wav);rmdirSync(folder)
    evidence('11_连续语控虚拟设备.json',record)
  }
})
