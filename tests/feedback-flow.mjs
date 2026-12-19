// End to end: synthetic Mandarin -> input MediaStream -> production recognizers
// -> actual interface and ledger -> decoded Web Audio output -> acoustic check.
// Silence the test browser and do not request access to the physical microphone.
import {spawnSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {openBrowser,delay} from './browser.mjs'
import {evidence} from './service.mjs'
import {syntheticSamples, variation} from './audio-samples.mjs'
const testRejections=process.argv.includes('--rejections')
const testClock=process.argv.includes('--clock')
import {createMandarin} from '../core/mandarin.mjs'
import {composeFeedback} from '../tools/feedback.mjs'
import assert from 'node:assert/strict'
const cwd=dirname(dirname(fileURLToPath(import.meta.url))),base='http://127.0.0.1:8534'
const service=spawn(process.execPath,['server.mjs','--port','8534','--memory'],{cwd,windowsHide:true,stdio:['ignore','pipe','pipe']})
let log='',browser
service.stdout.on('data',s=>log+=s)
service.stderr.on('data',s=>log+=s)
const result={at:new Date().toISOString(),mode:'独立 8534 端口。输入是合成普通话测试流，使用应用双引擎和真实业务状态。播放由浏览器 Web Audio 实时渲染，测试浏览器静音，用分析器测波形，再对播放缓冲区进行本机中文转写。不启用真实麦克风或系统读屏，不代表扬声器听感。',checks:[],errors:[],responses:[]}
const state=async()=>(await(await fetch(base+'/api/state')).json())
try{
  for(let i=0;i<100&&!log.includes(base+'/')&&service.exitCode==null;i++)await delay(80)
  assert(log.includes(base+'/'),'No private service started')
  const input=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File',join(cwd,'tests','synthetic.ps1')],{encoding:'utf8',maxBuffer:16000000,windowsHide:true})
  assert.equal(input.status,0)
  const samples=JSON.parse(input.stdout.replace(/^\uFEFF/,''))
  const was=process.cwd()
  process.chdir(join(cwd,'speech'))
  const asr=createMandarin()
  process.chdir(was)
  browser=await openBrowser({args:['--use-fake-device-for-media-stream','--mute-audio']})
  result.browser=browser.version()
  const p=await browser.newPage({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1380,height:1000}})
  p.setDefaultTimeout(15000)
  let actions=0,recordings=0
  p.on('request',r=>{
    if(!r.url().startsWith(base+'/'))result.errors.push('External request')
    if(r.url().endsWith('/api/speech'))recordings++
    if(r.url().endsWith('/api/command'))actions++
  })
  p.on('pageerror',e=>result.errors.push(e.message.slice(0,150)))
  await p.addInitScript(()=>{
    const q=window.captureQA={media:0,replies:[],overlap:false,blocks:0}
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
      q.media++
      const ac=new AudioContext()
      await ac.resume()
      const output=ac.createMediaStreamDestination()
      q.track=output.stream.getAudioTracks()[0]
      q.inject=async b64=>{
        if(!q.track.enabled)throw Error('Input not ready')
        const data=new Int16Array(Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer)
        const buf=ac.createBuffer(1,data.length,16000),dest=buf.getChannelData(0)
        for(let i=0;i<data.length;i++)dest[i]=data[i]/32768
        const src=ac.createBufferSource();src.buffer=buf;src.connect(output);src.start(ac.currentTime+.16)
      }
      return output.stream
    }})
    const connect=AudioNode.prototype.connect
    AudioNode.prototype.connect=function(...args){
      const value=connect.apply(this,args)
      if(this instanceof AudioBufferSourceNode&&args[0]===this.context.destination){
        const meter=this.context.createAnalyser();meter.fftSize=2048
        connect.call(this,meter)
        const raw=this.buffer.getChannelData(0),hz=this.buffer.sampleRate
        const out=new Int16Array(Math.floor(raw.length*16000/hz))
        for(let i=0;i<out.length;i++)out[i]=Math.max(-32767,Math.min(32767,Math.round(raw[Math.floor(i*hz/16000)]*32767)))
        let s='';const bytes=new Uint8Array(out.buffer)
        for(let k=0;k<bytes.length;k+=8192)s+=String.fromCharCode(...bytes.subarray(k,k+8192))
        const info={label:document.getElementById('feedback-status').textContent,seconds:this.buffer.duration,pcm:btoa(s),rate:this.playbackRate.value,peak:0,blocks:0,ended:false,track:q.track?.readyState||'none'}
        q.replies.push(info)
        const data=new Float32Array(2048)
        const interval=setInterval(()=>{
          meter.getFloatTimeDomainData(data)
          for(const x of data)info.peak=Math.max(Math.abs(x),info.peak)
          info.blocks++
          if(q.track?.readyState==='live'&&q.track.enabled)q.overlap=true
        },18)
        this.addEventListener('ended',()=>{clearInterval(interval);meter.disconnect();info.ended=true},{once:true})
      }
      return value
    }
  })
  async function check(label,v){assert(v,label);result.checks.push(label);console.log('OK',label)}
  const getStatus=async()=>await p.locator('#feedback-status').innerText()
  const listening=()=>p.waitForFunction(()=>document.querySelector('#mic-state').textContent.includes('正在听')&&window.captureQA.track?.enabled)
  const sounds=()=>p.evaluate(()=>window.captureQA.replies.length)
  async function read(label,index,keyword,wait=true){
    await p.waitForFunction(n=>window.captureQA.replies.length>n,index)
    await p.waitForFunction(n=>window.captureQA.replies[n].peak>.01,index)
    if(wait)await p.waitForFunction(n=>window.captureQA.replies[n].ended,index,{timeout:25000})
    const item=await p.evaluate(n=>{const row=window.captureQA.replies[n];const copy={...row};delete row.pcm;return copy},index)
    const pcm=Buffer.from(item.pcm,'base64');delete item.pcm
    const transcript=asr(pcm);item.digest=createHash('sha256').update(pcm).digest('hex')
    pcm.fill(0)
    result.responses.push({...item,transcript,testStep:label})
    console.log(label,item.seconds.toFixed(2),item.label,transcript)
    assert(item.label.includes(keyword)&&item.peak>.01)
    assert(transcript.length>1)
    return result.responses.at(-1)
  }
  await p.goto(base+'/#staff')
  await p.waitForSelector('#voice-start:enabled')
  await check('首次默认启用语音反馈',await p.isChecked('#voice-speak'))
  if(testRejections){
    const clips=syntheticSamples()
    const cases=[
      ['Yaoyao','我在喝咖啡'],['Huihui','确认下岗吗'],['Kangkang','不要查看今日班次'],['Yaoyao','不要确认下岗'],['Yaoyao','查看今日班次']
    ]
    await p.selectOption('#employee','E04')
    const first=await state()
    await p.click('#mic-toggle')
    for(const [voice,phrase] of cases){
      await listening()
      const index=await sounds()
      const clip=clips.find(c=>c.voice.endsWith(voice)&&c.text===phrase)
      assert(clip)
      const pcm=variation(clip.pcm,'clean')
      const response=p.waitForResponse(r=>r.url()===base+'/api/speech')
      await p.evaluate(raw=>window.captureQA.inject(raw),pcm.toString('base64'))
      const data=await(await response).json()
      pcm.fill(0)
      const isToday=phrase==='查看今日班次'
      assert.equal(data.token,isToday?'today':'ignore')
      const key=isToday?'员工四号':'没有执行任何操作'
      const reply=await read(phrase,index,key)
      reply.testPhrase=phrase
      reply.reason=data.reason
      await check(phrase+'的播报经本机回听包含「'+key+'」',reply.ended&&reply.transcript.includes(key))
      assert.equal((await state()).version,first.version)
    }
    await listening()
    await check('拒识后可继续查班。未写入业务数据，播报与收音没有重叠。',actions===0&&recordings===cases.length&&!(await p.evaluate(()=>window.captureQA.overlap)))
    await p.keyboard.press('Escape')
  }else{
    if(testClock){
      await p.click('#clock-start')
      await p.waitForSelector('#train:visible')
      await p.click('#train')
      await p.waitForSelector('.completed')
      await p.click('#clock-start')
      await p.waitForSelector('#clock-pause')
      await p.waitForSelector('#feedback-stop:visible')
      await p.click('#feedback-stop')
      await check('测试副本用按钮完成培训和上岗，之后用语音暂停、继续与下岗',actions===2&&recordings===0)
    }else{
      await p.click('#feedback-preview')
      const intro=await read('试听',0,'你好')
      await check('试听有真实输出，没有申请麦克风或发出识别请求',intro.ended&&recordings===0&&(await p.evaluate(()=>window.captureQA.media))===0)
      const seed=await state()
      const day=new Date(seed.now+8*3600000).getUTCDay()||7
      const slot=seed.audit.slots.find(s=>s.day===day&&s.assigned.length)
      const id=slot.assigned[0]
      await p.selectOption('#employee',id)
      await p.click('#today-button')
      const today=await read('点击查班',1,'班次')
      const spoken=composeFeedback('today',{person:{identity:id,date:{day},today:seed.audit.slots.filter(s=>s.day===day&&s.assigned.includes(id))}})
      await check('按当前班表读员工、星期和起止时间',today.label.includes(spoken.text))
      await p.click('#feedback-replay')
      const rep=await read('重播',2,'班次',false)
      await p.click('#feedback-stop')
      await check('重播音频一致，不重复识别或提交',rep.digest===today.digest&&actions===0&&recordings===0)
      await p.uncheck('#voice-speak')
      await p.click('#today-button');await delay(300)
      await check('关闭后查班仅显示文字',(await sounds())===3)
      await p.reload();await p.waitForSelector('#voice-start:enabled')
      await check('刷新后保留关闭偏好',!await p.isChecked('#voice-speak'))
      await p.selectOption('#employee','E04')
      await p.check('#voice-speak')
      await read('重新开启',0,'已开启',false)
      await p.click('#feedback-stop')
    }
    await p.click('#mic-toggle');await listening()
    async function say(phrase,needle,delta=0,final=false){
      await listening()
      const before=await state(),index=await sounds()
      await p.evaluate(raw=>window.captureQA.inject(raw),samples[phrase])
      const reply=await read(phrase,index,needle)
      assert.equal((await state()).version,before.version+delta)
      if(!final)await listening()
      return reply
    }
    if(testClock){
      await say('暂停','确认暂停')
      await say('确认暂停','已暂停',1)
      await say('继续','确认继续')
      const resumed=await say('确认继续','已继续计时',1)
      await check('确认继续后实际计时恢复，播报与记录一致',resumed.transcript.includes('继续计时')&&(await state()).records.E04.current.events.length===3)
    }else{
      await say('查看今日班次','员工四号')
      await say('上岗','先完成')
      await say('培训打卡','确认打卡')
      await say('确认打卡','已完成培训',1)
      await say('上岗','确认上岗')
      await say('确认上岗','已上岗',1)
    }
    await say('下岗','确认下岗')
    const finished=await say('确认下岗','本次结算金额',1,true)
    const final=await state()
    const bill=final.records.E04.past[0]
    result.receipt={seconds:bill.seconds,fen:bill.fen}
    const correct=composeFeedback('success',{person:{identity:'E04',last:bill},action:'finish'})
    await check('下岗麦克风已释放，结算播报包含实际秒数和金额',finished.track==='ended'&&finished.label.includes(correct.text)&&final.records.E04.past.length===1)
    if(testClock){
      assert.deepEqual(bill.events.map(e=>e.kind),['start','pause','resume','finish'])
      await check('六条计时口令仅提交暂停、继续和下岗。播报与收音没有重叠。',!(await p.evaluate(()=>window.captureQA.overlap))&&actions===5&&recordings===6)
    }else await check('播报期间未打开输入音轨，八条口令只做三次业务写入',!(await p.evaluate(()=>window.captureQA.overlap))&&actions===3&&recordings===8)
    const nextIndex=await sounds()
    await p.click('#feedback-replay')
    const replay=await read('重听下岗结算',nextIndex,'下岗',false)
    await p.keyboard.press('Escape')
    await check('重听结算不重复计费，Esc 立即停播',replay.digest===finished.digest&&(await state()).version===final.version&&await p.locator('#feedback-stop').isHidden())
  }
  assert.deepEqual(result.errors,[])
  result.status='通过'
}finally{
  await browser?.close()
  if(service.exitCode==null&&!service.killed){const end=once(service,'exit');service.kill();await end}
  evidence(testRejections?'30_拒识与继续收音.json':testClock?'33_暂停继续与下岗播报.json':'27_语音反馈与回听.json',result)
}
