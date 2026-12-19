import {spawn} from 'node:child_process'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {writeFileSync,mkdirSync} from 'node:fs'
const root=dirname(dirname(fileURLToPath(import.meta.url)))
export const base='http://127.0.0.1:8134'
export const state=async()=>(await fetch(base+'/api/state')).json()
export const post=async cmd=>fetch(base+'/api/command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(cmd)})
export async function command(cmd) {
  const response=await post({version:(await state()).version,...cmd})
  const result=await response.json()
  if(!response.ok)throw Error(result.error)
  return result
}
export async function reset(){return command({type:'reset',confirm:true})}
export function evidence(name,data) {
  const dir=process.env.EVIDENCE_DIR||join(root,'_working','复跑')
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,name),typeof data==='string'?data:JSON.stringify(data,null,2),'utf8')
}
export async function launchServer({persist=false,cwd=root}={}) {
  if(process.env.CAFE_URL&&process.env.CAFE_URL!==base)throw Error('This test only uses its own local ephemeral 8134 service.')
  const server=spawn(process.execPath,['server.mjs','--port','8134',...(persist?[]:['--memory'])],{cwd,windowsHide:true,stdio:['ignore','pipe','pipe']})
  let data=''
  server.stdout.on('data',buf=>data+=buf.toString())
  server.stderr.on('data',buf=>data+=buf.toString())
  const stop=async()=>{
    if(server.exitCode==null&&server.signalCode==null){
      const exiting=once(server,'exit')
      server.kill('SIGTERM')
      await exiting
    }
  }
  for(let tries=0;tries<100;tries++) {
    await delay(80)
    if(server.exitCode!=null)throw Error('Server exited. '+data)
    if(data.includes(base+'/'))return stop
  }
  await stop();throw Error('Server launch timeout. '+data)
}
export async function pilot(work){
  const stop=await launchServer()
  try{await work()}finally{await stop()}
}

