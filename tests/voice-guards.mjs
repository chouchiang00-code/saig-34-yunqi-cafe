// Safety and navigation tests with generated in-memory speech. Hardware capture is disabled.
import {openBrowser,openPage,delay} from './browser.mjs'
import {pilot,base,state,evidence,command} from './service.mjs'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'

await pilot(async()=>{
 const record={date:new Date().toISOString(),mode:'禁止物理收音。Web Audio 测试流由本机合成语音生成。原生工作线程、本机接口和识别器均为实际应用。',checks:[],errors:[]}
 const browser=await openBrowser({args:['--use-fake-device-for-media-stream','--disable-audio-output']})
 try{
  record.browser=browser.version()
  const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File','tests/synthetic.ps1'],{encoding:'utf8',maxBuffer:16*1024*1024,windowsHide:true})
  if(result.status)throw Error(result.stderr)
  const pcm=JSON.parse(result.stdout.replace(/^\uFEFF/,''))
  const p=await browser.newPage({locale:'zh-CN',timezoneId:'Asia/Shanghai'})
  p.setDefaultTimeout(16000);p.on('pageerror',err=>record.errors.push(err.message))
  let requests=0
  p.on('request',r=>{if(!r.url().startsWith(base+'/'))record.errors.push('外部请求');if(r.url()===base+'/api/speech')requests++})
  const cd=await p.context().newCDPSession(p)
  const {targetInfo}=await cd.send('Target.getTargetInfo')
  await cd.send('Browser.setPermission',{permission:{name:'microphone'},setting:'denied',origin:base,browserContextId:targetInfo.browserContextId})
  await p.addInitScript(()=>{
    window.testMode='quiet';window.handles=[];window.control={}
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async constraints=>{
      if(!constraints.audio)throw Error('audio expected')
      const ctx=new AudioContext(),dest=ctx.createMediaStreamDestination()
      const track=dest.stream.getAudioTracks()[0]
      window.handles.push(track);window.control.last=track
      const mode=window.testMode
      if(mode==='slow')await new Promise(resolve=>window.control.allow=resolve)
      await ctx.resume()
      if(window.testSignal){
        const bytes=Uint8Array.from(atob(window.testSignal),x=>x.charCodeAt(0))
        const data=new Int16Array(bytes.buffer)
        const buf=ctx.createBuffer(1,data.length,16000)
        const samples=buf.getChannelData(0)
        for(let i=0;i<data.length;i++)samples[i]=data[i]/32768
        const src=ctx.createBufferSource();src.buffer=buf;src.connect(dest);src.start(ctx.currentTime+.36)
      }else{
        const oscillator=ctx.createOscillator(),level=ctx.createGain();level.gain.value=mode==='volume'?.045:0
        oscillator.connect(level);level.connect(dest);oscillator.start()
      }
      const checker=setInterval(()=>{if(track.readyState==='ended'){clearInterval(checker);ctx.close().catch(()=>{})}},300)
      return dest.stream
    }})
  })
  await p.goto(base+'/#staff');await p.waitForSelector('#voice-start:enabled')
  const check=async(label,test=true)=>{
   assert.ok(test,label)
   record.checks.push({label,at:new Date().toISOString(),version:(await state()).version,requests})
   console.log('通过',label)
  }
  const change=async(mode='',input=null)=>p.evaluate(([mode,data])=>{window.testMode=mode;window.testSignal=data},[mode,input?pcm[input]:null])
  const closed=async()=>p.waitForFunction(()=>window.handles.length&&window.handles.every(x=>x.readyState==='ended')&&document.querySelector('#mic-toggle').getAttribute('aria-pressed')==='false')
  const listening=async()=>p.waitForFunction(()=>document.querySelector('#mic-state').textContent.includes('正在听'))
  const ask=async(what,token,txt)=>{
   await change('phrase',what)
   const response=p.waitForResponse(r=>r.url()===base+'/api/speech')
   await p.click('#voice-start')
   const result=await (await response).json()
   await closed()
   const reply=await p.locator('#voice-note').innerText()
   assert.equal(result.token,token,what+' '+reply)
   if(txt)assert.ok(reply.includes(txt),reply+' 不含 '+txt)
   await check(what+' → '+token)
  }
  await change('slow')
  await p.keyboard.press('Alt+m')
  await p.waitForFunction(()=>!!window.control.allow)
  await p.keyboard.press('Escape')
  await p.evaluate(()=>window.control.allow());await closed()
  await check('延迟授权到达前按 Esc，迟到音轨也被停止',requests===0)
  await change('volume')
  await p.click('#mic-test')
  await p.waitForFunction(()=>document.querySelector('#mic-level').value>0)
  await closed()
  await check('仅检测输入电平，无识别请求',requests===0&&(await p.locator('#voice-note').innerText()).includes('收到麦克风输入'))
  await change()
  await p.click('#mic-toggle');await listening()
  await p.click('a[href="#schedule"]');await closed()
  await check('手动切页立即停止',requests===0)
  await p.keyboard.press('Alt+m');await listening()
  await p.click('#edit');await closed();await p.keyboard.press('Escape')
  await check('手动编辑班表时关闭麦克风',requests===0)
  await p.click('#mic-toggle');await listening();await p.keyboard.press('Alt+m');await closed()
  await check('快捷键再次按下可停止',requests===0)
  await p.click('#mic-toggle');await listening();await p.evaluate(()=>window.control.last.dispatchEvent(new Event('ended')));await closed()
  await check('模拟设备断开时停止',requests===0)
  await p.click('a[href="#staff"]');await p.waitForSelector('#voice-start:enabled')
  await p.uncheck('#continuous')
  await p.click('#voice-start');await closed()
  await check('空白单句不发送、不执行',requests===0&&(await state()).version===1)
  await ask('开始培训','lesson','交接')
  await ask('培训打卡','train','确认打卡')
  await ask('选择员工二十号','employee-E20','E20')
  await ask('确认打卡','confirm-train','没有匹配')
  await check('切换员工清空旧确认，无跨员工写入',(await state()).version===1)
  await ask('选择员工四号','employee-E04','E04')
  await ask('工时结算','ledger','工时结算')
  assert.ok(p.url().endsWith('#ledger'))
  await ask('查看排班','schedule','本周')
  await ask('我的工作台','staff','工作台')
  await ask('语音帮助','help','口令表')
  await check('语音帮助可以展开设备与口令',await p.locator('#mic-details').evaluate(x=>x.open))
  await ask('培训打卡','train','确认打卡')
  const version=(await state()).version
  await command({type:'replan'})
  await ask('确认打卡','confirm-train','未确认成功')
  await p.waitForFunction(()=>document.querySelector('#voice-confirm').hidden)
  await delay(400)
  await check('外部窗口更新后确认旧操作被服务拒绝',(await state()).version===version+1&&!(await state()).data.employees[3].trained)
  await ask('培训打卡','train','确认打卡')
  await p.waitForFunction(()=>document.querySelector('#voice-note').textContent.includes('超时'),null,{timeout:34000})
  await ask('确认打卡','confirm-train','没有匹配')
  await check('30 秒确认过期后拒绝旧口令',!(await state()).data.employees[3].trained)
  await ask('停止语音','stop','已停止语音')
  await check('测试结束所有音轨已释放',await p.evaluate(()=>window.handles.every(t=>t.readyState==='ended')))
  assert.deepEqual(record.errors,[])
  record.status='通过'
 }finally{await browser.close();evidence('12_语音保护与跨页.json',record)}
})
