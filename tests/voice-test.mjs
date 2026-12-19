import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {pilot,state,evidence,base} from './service.mjs'
import {openBrowser} from './browser.mjs'

// No physical microphone accesses. Only a browser-generated test MediaStream is used.
// The native Windows recognizer, application AudioWorklet, local HTTP transport and
// controller are unchanged. Do not treat this as a microphone or screen-reader test.
await pilot(async()=>{
  const caps=await (await fetch(base+'/api/capabilities')).json()
  if(!caps.available)throw Error('Windows zh-CN local engine unavailable. Test not executed.')
  const synthetic=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File','tests/synthetic.ps1'],{encoding:'utf8',maxBuffer:15*1024*1024,windowsHide:true})
  if(synthetic.status)throw Error(synthetic.stderr)
  const pcm=JSON.parse(synthetic.stdout.replace(/^\uFEFF/,''))
  const log={date:new Date().toISOString(),engine:caps.engine,fixture:'Microsoft Huihui Desktop 合成语音 → Web Audio 测试输入 → 应用 AudioWorklet → 本机双引擎识别 → 业务状态。物理麦克风未测试。',steps:[]}
  const browser=await openBrowser({args:['--use-fake-device-for-media-stream']})
  try {
    log.browser=browser.version()
    const p=await browser.newPage({locale:'zh-CN',timezoneId:'Asia/Shanghai'})
    p.setDefaultTimeout(16000)
    p.on('pageerror',err=>console.error('Browser page error',err))
    // Forbid physical-device access even in case the synthetic test setup fails.
    const cd=await p.context().newCDPSession(p)
    const {targetInfo}=await cd.send('Target.getTargetInfo')
    await cd.send('Browser.setPermission',{permission:{name:'microphone'},setting:'denied',origin:base,browserContextId:targetInfo.browserContextId})
    await p.addInitScript(()=>{
      Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async constraints=>{
        if(!constraints.audio||!window.testSignal)throw Error('missing fixture')
        const raw=atob(window.testSignal), arr=new Uint8Array(raw.length)
        for(let i=0;i<raw.length;i++)arr[i]=raw.charCodeAt(i)
        const data=new Int16Array(arr.buffer)
        const ac=new AudioContext()
        const buffer=ac.createBuffer(1,data.length,16000)
        const target=buffer.getChannelData(0)
        for(let i=0;i<data.length;i++)target[i]=data[i]/32768
        const src=ac.createBufferSource()
        src.buffer=buffer
        const dest=ac.createMediaStreamDestination()
        src.connect(dest);await ac.resume()
        src.start(ac.currentTime+.32)
        src.onended=()=>setTimeout(()=>ac.close(),1500)
        return dest.stream
      }})
    })
    await p.goto(base+'/#staff')
    await p.waitForSelector('#voice-start:enabled')
    await p.uncheck('#continuous')
    async function say(phrase,token,text,delta=0){
      const before=(await state()).version
      await p.evaluate(data=>window.testSignal=data,pcm[phrase])
      const resultPromise=p.waitForResponse(r=>r.url()===base+'/api/speech')
      await p.click('#voice-start')
      const response=await resultPromise
      const result=await response.json()
      await p.waitForFunction(()=>document.querySelector('#voice-start').textContent.includes('开始说话'))
      const after=await state()
      const note=await p.locator('#voice-note').innerText()
      const row={phrase,token:result.token,confidence:result.confidence,expectedToken:token,versionBefore:before,versionAfter:after.version,deltaExpected:delta,feedback:note}
      log.steps.push(row);console.log(phrase,result,note)
      assert.equal(result.token,token)
      assert.equal(after.version,before+delta)
      assert(note.includes(text))
    }
    await say('查看今日班次','today','今天')
    await say('上岗','start','培训')
    await say('开始培训','lesson','交接')
    await say('培训打卡','train','确认打卡')
    await say('确认打卡','confirm-train','培训打卡',1)
    await say('上岗','start','确认上岗')
    await say('确认下岗','confirm-finish','没有匹配')
    await say('今天天气真好','ignore','未识别')
    await say('不要上岗','ignore','未识别')
    await say('暂时不要确认暂停','ignore','未识别')
    await say('暂停计时以后会保留我的工时吗','ignore','未识别')
    await say('上岗','start','确认上岗')
    await say('确认上岗','confirm-start','已上岗',1)
    await say('暂停','pause','确认暂停')
    await say('确认暂停','confirm-pause','已暂停',1)
    await say('查看工时','time','净工时')
    await say('继续','resume','确认继续')
    await say('确认继续','confirm-resume','已继续',1)
    await say('先别下岗','ignore','未识别')
    await say('下岗','finish','确认下岗')
    await say('确认下岗以后应该注意哪些事项','ignore','未识别')
    await say('下岗','finish','确认下岗')
    await say('取消','cancel','已取消')
    await say('确认下岗','confirm-finish','没有匹配')
    await say('下岗','finish','确认下岗')
    await say('确认下岗','confirm-finish','已下岗',1)
    const ended=(await state()).records.E04
    assert.equal(ended.past.length,1)
    assert.deepEqual(ended.past[0].events.map(x=>x.kind),['start','pause','resume','finish'])
    log.final=ended.past[0]
    log.status='通过'
  } finally {
    evidence('04_合成语音识别链路.json',log)
    await browser.close()
  }
})
