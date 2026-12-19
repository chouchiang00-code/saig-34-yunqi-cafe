// Output and capture use independent clocks. This player never asks for a microphone.
function createFeedbackPlayer(onState){
  let ac=null,job=null,serial=0,closeTimer
  const decoded=new Map()
  const installed=()=>{
    try{return (window.speechSynthesis?.getVoices()||[]).filter(x=>x.localService&&/^zh[-_](CN|Hans)/i.test(x.lang))}
    catch{return []}
  }
  function end(j,result){
    if(!j||j.done)return
    j.done=true;clearTimeout(j.timer)
    if(job===j)job=null
    if(j.source){
      j.source.onended=null
      try{j.source.stop()}catch{}
      j.source.disconnect()
    }
    if(j.native){
      j.native.onend=j.native.onerror=null
      try{window.speechSynthesis.cancel()}catch{}
    }
    onState(false,result)
    j.resolve(result)
    clearTimeout(closeTimer);closeTimer=setTimeout(release,45000)
  }
  function halt(){if(job)end(job,'stopped')}
  function release(){
    if(job)return
    const old=ac;ac=null;decoded.clear()
    if(old&&old.state!=='closed')old.close().catch(()=>{})
  }
  function prime(){
    clearTimeout(closeTimer)
    try{
      if(!ac||ac.state==='closed'){ac=new AudioContext();decoded.clear()}
      if(ac.state!=='running')ac.resume().catch(()=>{})
    }catch{}
    closeTimer=setTimeout(release,45000)
  }
  async function unit(ctx,key){
    if(decoded.has(key))return decoded.get(key)
    const data=Uint8Array.from(atob(spokenUnits[key]),ch=>ch.charCodeAt(0))
    const audio=await ctx.decodeAudioData(data.buffer)
    const mono=audio.getChannelData(0),hz=audio.sampleRate
    let l=0,r=mono.length
    while(l<r&&Math.abs(mono[l])<.004)l++
    while(r>l&&Math.abs(mono[r-1])<.004)r--
    if(r-l<hz*.03)throw Error('Silent feedback')
    const signal=mono.slice(Math.max(0,l-Math.round(hz*.025)),Math.min(mono.length,r+Math.round(hz*.045)))
    if(ctx===ac){if(decoded.size>=120)decoded.delete(decoded.keys().next().value);decoded.set(key,signal)}
    return signal
  }
  async function builtIn(j){
    if(j.done||job!==j)return
    try{
      prime()
      const ctx=ac
      if(!ctx)throw Error()
      await ctx.resume()
      if(j.done||job!==j)return
      const parts=await Promise.all(j.reply.words.map(key=>unit(ctx,key)))
      if(j.done||job!==j)return
      const labels=j.reply.words.map(k=>replyText[k])
      const pads=labels.map((s,i)=>Math.round(ctx.sampleRate*(/[。！？]$/.test(s)?.16:/，$/.test(s)?.075:['hour','minute','second','yuan','fen','person','count'].includes(j.reply.words[i])?.044:.006)))
      const len=parts.reduce((n,p,i)=>n+p.length+pads[i],0)
      const audio=ctx.createBuffer(1,len,ctx.sampleRate)
      let pos=0
      for(let i=0;i<parts.length;i++){audio.copyToChannel(parts[i],0,pos);pos+=parts[i].length+pads[i]}
      const source=ctx.createBufferSource()
      j.source=source
      source.buffer=audio
      source.playbackRate.value=j.rate
      source.connect(ctx.destination)
      source.onended=()=>end(j,'done')
      clearTimeout(j.timer)
      j.timer=setTimeout(()=>end(j,'error'),audio.duration*1000/j.rate+3000)
      source.start()
    }catch{if(!j.done)end(j,'error')}
  }
  function play(reply,voice,rate){
    halt();clearTimeout(closeTimer)
    const native=voice?installed().find(v=>v.voiceURI===voice):null
    return new Promise(resolve=>{
      const j={reply,resolve,rate,serial:++serial}
      job=j
      onState(true,'playing',reply.text)
      function useBank(){
        if(job!==j||j.done||j.fallback)return
        j.fallback=true
        if(j.native){
          j.native.onend=j.native.onerror=null
          try{window.speechSynthesis.cancel()}catch{}
          j.native=null
        }
        clearTimeout(j.timer)
        j.timer=setTimeout(()=>end(j,'error'),4200)
        builtIn(j)
      }
      if(!native)return useBank()
      try{
        const text=new SpeechSynthesisUtterance(reply.text)
        j.native=text
        text.lang=native.lang;text.voice=native;text.rate=rate
        text.onstart=()=>{if(j.native!==text||j.done)return;clearTimeout(j.timer);j.timer=setTimeout(()=>end(j,'error'),Math.max(14000,reply.text.length*550/rate))}
        text.onend=()=>end(j,'done')
        text.onerror=useBank
        j.timer=setTimeout(useBank,2000)
        speechSynthesis.speak(text)
      }catch{useBank()}
    })
  }
  return {prime,halt,play,installed,release,get playing(){return !!job}}
}
