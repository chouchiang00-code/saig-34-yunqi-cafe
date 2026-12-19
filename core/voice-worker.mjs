import {spawn} from 'node:child_process'
import {join} from 'node:path'

// The HTTP layer permits a single request at a time. A new request is never
// attached to a worker which could still have an undelivered previous result.
export function makeSpeechWorker(root){
  let current=null
  function retire(w){
    if(!w||w.done)return
    w.done=true
    if(current===w)current=null
    clearTimeout(w.expire);clearTimeout(w.idle)
    const onEnd=w.resolve
    w.resolve=null
    try{w.proc.stdin.end()}catch{}
    if(w.proc.exitCode===null&&!w.proc.killed)w.proc.kill()
    onEnd?.({available:false,token:'ignore'})
  }
  function start(){
    const exe=join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
    const proc=spawn(exe,['-NoProfile','-NonInteractive','-File',join(root,'tools','voice-session.ps1')],{windowsHide:true,stdio:['pipe','pipe','ignore']})
    const w={proc,line:'',resolve:null,done:false}
    proc.once('error',()=>retire(w))
    proc.stdin.on('error',()=>retire(w))
    proc.once('close',()=>retire(w))
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data',chunk=>{
      if(w.done)return
      w.line+=chunk
      if(w.line.length>4096||!w.resolve)return retire(w)
      if(!w.line.includes('\n'))return
      const line=w.line.replace(/^\uFEFF/,'').trim()
      w.line=''
      let answer
      try{answer=JSON.parse(line)}catch{return retire(w)}
      if(!answer||typeof answer.token!=='string'||answer.available===false||!Number.isFinite(answer.confidence))return retire(w)
      clearTimeout(w.expire)
      const done=w.resolve;w.resolve=null
      w.idle=setTimeout(()=>retire(w),16000)
      done(answer)
    })
    return w
  }
  const close=()=>retire(current)
  process.once('exit',close)
  return {
    close,
    recognize(clip){
      if(process.platform!=='win32'||current?.resolve)return Promise.resolve({available:false,token:'ignore'})
      const w=current??=start()
      clearTimeout(w.idle)
      return new Promise(resolve=>{
        w.resolve=resolve
        w.expire=setTimeout(()=>retire(w),12000)
        try{w.proc.stdin.write(clip.toString('base64')+'\n')}catch{retire(w)}
      })
    }
  }
}
