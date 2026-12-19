import {fork} from 'node:child_process'
import {join} from 'node:path'
import {existsSync} from 'node:fs'

// A native model failure must not interrupt scheduling or leave a delayed
// recognition result available to the next person.
export function makeMandarinWorker(root){
  let current
  const missing=process.platform!=='win32'||process.arch!=='x64'||!['sherpa-onnx.node','model.int8.onnx','tokens.txt','onnxruntime.dll','sherpa-onnx-c-api.dll'].every(f=>existsSync(join(root,'speech',f)))
  function retire(w){
    if(!w||w.dead)return
    w.dead=true
    clearTimeout(w.timer)
    if(w===current)current=undefined
    w.readyResolve(false)
    w.finish?.(null)
    w.finish=null
    if(w.proc.exitCode===null&&!w.proc.killed)w.proc.kill()
  }
  function create(){
    const proc=fork(join(root,'core','mandarin-session.mjs'),[],{cwd:join(root,'speech'),stdio:['ignore','ignore','ignore','ipc'],windowsHide:true,serialization:'advanced',execArgv:[]})
    const w={proc,waiting:true,dead:false,finish:null}
    w.ready=new Promise(r=>{w.readyResolve=r})
    w.arm=ms=>{clearTimeout(w.timer);w.timer=setTimeout(()=>retire(w),ms);w.timer.unref()}
    w.arm(9000)
    proc.once('error',()=>retire(w))
    proc.once('exit',()=>retire(w))
    proc.once('disconnect',()=>retire(w))
    proc.on('message',data=>{
      if(w.dead)return
      if(w.waiting&&data?.ready===true){
        w.waiting=false;w.arm(105000);w.readyResolve(true);return
      }
      if(!w.finish||typeof data?.text!=='string'||data.text.length>160)return retire(w)
      const finish=w.finish;w.finish=null
      w.arm(105000);finish(data.text)
    })
    return w
  }
  async function probe(){
    if(missing)return false
    try{return await (current??=create()).ready}catch{return false}
  }
  async function recognize(pcm){
    if(!await probe())return null
    const w=current
    if(!w||w.finish||w.dead)return null
    return new Promise(resolve=>{
      w.finish=resolve;w.arm(9000)
      try{w.proc.send(pcm,err=>{if(err)retire(w)})}catch{retire(w)}
    })
  }
  const close=()=>retire(current)
  process.once('exit',close)
  return {probe,recognize,close}
}
