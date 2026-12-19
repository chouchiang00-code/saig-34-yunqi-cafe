import {openBrowser,delay} from './browser.mjs'
import {evidence} from './service.mjs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {tmpdir} from 'node:os'
import {writeFileSync,mkdtempSync,unlinkSync,rmdirSync} from 'node:fs'
import {syntheticSamples,variation} from './audio-samples.mjs'
import assert from 'node:assert/strict'
const root=dirname(dirname(fileURLToPath(import.meta.url)))
const base='http://127.0.0.1:8434'
const clips=syntheticSamples()
const cases=[
 ['Yaoyao','查看今日班次','echo','auto','today'],
 ['Kangkang','查看今日班次','quiet','auto','today'],
 ['Huihui','查看今日班次','room','auto','today'],
 ['Yaoyao','查看今日班次','pause','manual','today'],
 ['Kangkang','我今天几点上班','clean','manual','today'],
 ['Huihui','确认下岗吗','clean','manual','ignore'],
 ['Yaoyao','我在喝咖啡','clean','auto','ignore'],
 ['Kangkang','不要查看今日班次','clean','auto','ignore']
]
const log={at:new Date().toISOString(),mode:'独立 8434 内存服务。浏览器文件虚拟麦克风，真实 getUserMedia 与 AudioWorklet，语音为 Windows 合成。禁止访问真人麦克风。',steps:[],errors:[]}
const dir=mkdtempSync(join(tmpdir(),'cafe34-audio-'))
const server=spawn(process.execPath,['server.mjs','--memory','--port','8434'],{cwd:root,stdio:['ignore','pipe','pipe'],windowsHide:true})
let started=''
server.stdout.on('data',b=>started+=b.toString())
server.stderr.on('data',b=>started+=b.toString())
const version=async()=>(await(await fetch(base+'/api/version')).json()).version
function wave(audio){
 const b=Buffer.alloc(44);b.write('RIFF');b.writeUInt32LE(36+audio.length,4);b.write('WAVEfmt ',8)
 b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28)
 b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(audio.length,40)
 return Buffer.concat([b,audio])
}
function withPause(pcm){
 let best=Infinity,pos=0
 for(let n=22000;n<38000;n+=160){
   let sum=0
   for(let i=n;i<n+320;i+=2)sum+=Math.abs(pcm.readInt16LE(i))
   if(sum<best){best=sum;pos=n+160}
 }
 return Buffer.concat([pcm.subarray(0,pos),Buffer.alloc(38400),pcm.subarray(pos)])
}
try{
 for(let i=0;i<150&&!started.includes(base+'/')&&server.exitCode==null;i++)await delay(50)
 assert(started.includes(base+'/'),'Unable to start an isolated 8434 service')
 const cap=await (await fetch(base+'/api/capabilities')).json()
 assert(cap.mandarin&&cap.native)
 for(const [voice,text,style,mode,expected] of cases){
  const sample=clips.find(c=>c.voice.endsWith(voice)&&c.text===text)
  assert(sample,'Missing test voice '+voice)
  const block=style==='pause'?withPause(sample.pcm):variation(sample.pcm,style)
  const pcm=Buffer.concat([Buffer.alloc(19200),block,Buffer.alloc(96000)])
  const file=join(dir,'input.wav')
  writeFileSync(file,wave(pcm))
  const b=await openBrowser({args:['--disable-audio-output','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture='+file+'%noloop']})
  try{
   log.browser=b.version()
   const p=await b.newPage({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1090,height:880}})
   p.setDefaultTimeout(12000)
   let requests=0,mutations=0
   p.on('pageerror',err=>log.errors.push(err.message))
   p.on('request',r=>{if(r.url().endsWith('/api/speech'))requests++;if(!r.url().startsWith(base+'/'))log.errors.push('External request')})
   await p.route('**/api/command',r=>{mutations++;r.abort()})
   await p.goto(base+'/#staff')
   await p.waitForSelector('#voice-start:enabled')
   if(mode==='auto')await p.uncheck('#continuous')
   const response=p.waitForResponse(r=>r.url()===base+'/api/speech',{timeout:13000}).catch(()=>null)
   await p.click(mode==='manual'?'#mic-whole':'#mic-toggle')
   await p.waitForFunction(()=>document.querySelector('#mic-state').textContent.includes('正在听'))
   const virtual=await p.evaluate(async()=> (await navigator.mediaDevices.enumerateDevices()).some(d=>d.kind==='audioinput'&&/fake/i.test(d.label)))
   if(mode==='manual'){
    await delay(Math.min(5400,Math.round((block.length+21200)/32)))
    assert.equal(requests,0,'Premature submission during a pause')
    assert.equal(await p.locator('#mic-whole').innerText(),'说完识别')
    await p.click('#mic-whole')
   }
   const answer=await response, data=answer?await answer.json():{}
   await p.waitForFunction(()=>document.querySelector('#mic-toggle').getAttribute('aria-pressed')==='false')
   const result={voice,text,style,mode,expected,actual:data.token,source:data.source,reason:data.reason,virtual,requests,mutations,version:await version(),label:await p.locator('#heard-command').textContent(),feedback:await p.locator('#voice-note').innerText()}
   log.steps.push(result)
   console.log(voice,text,style,mode,expected,result.actual,result.feedback)
   if(text==='我在喝咖啡'){
    await p.click('#day-shortcut')
    assert.match(await p.locator('#heard-command').innerText(),/手动查看/)
    assert.match(await p.locator('#voice-note').innerText(),/今天/)
    assert.equal(requests,1)
    result.manualFallback=true
   }
   result.ok=!!(virtual&&requests===1&&mutations===0&&result.version===1&&result.actual===expected&&(expected==='today'?result.feedback.includes('今天'):result.feedback.includes('未识别')))
  }finally{await b.close();unlinkSync(file)}
 }
 assert.deepEqual(log.errors,[])
 assert(log.steps.every(r=>r.ok))
 log.status='通过'
}finally{
 if(server.exitCode==null&&!server.killed){const end=once(server,'exit');server.kill();await end}
 rmdirSync(dir);evidence('23_整句与自动收音.json',log)
}
