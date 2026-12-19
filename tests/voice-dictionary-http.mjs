// Windows, Node 20+. Uses only a dedicated memory-only service of its own.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {dirname,join,resolve} from 'node:path'
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const cwd=dirname(dirname(fileURLToPath(import.meta.url)))
const target=resolve(process.argv[2]||join(cwd,'_working','voice-dictionary'))
const base='http://127.0.0.1:8334'
const proc=spawn(process.execPath,['server.mjs','--memory','--port','8334'],{cwd,stdio:['ignore','pipe','pipe'],windowsHide:true})
let log=''
proc.stdout.on('data',b=>log+=b.toString())
proc.stderr.on('data',b=>log+=b.toString())
const hash=file=>createHash('sha256').update(readFileSync(join(cwd,file))).digest('hex')
const digest=()=>({server:hash('server.mjs'),dictionary:hash('data/phrases.json'),recognizer:hash('tools/speech.ps1')})
const startDigest=digest()
try{
  for(let i=0;i<70&&!log.includes(base+'/');i++){
    if(proc.exitCode!==null)throw Error('Own test process failed. '+log)
    await delay(100)
  }
  assert(log.includes(base+'/'),'No independent service, refusing to send requests.')
  const get=async path=>(await fetch(base+path)).json()
  const before=await get('/api/version')
  assert.equal(before.version,1)
  const cap=await get('/api/capabilities')
  assert.equal(cap.available,true)
  mkdirSync(target,{recursive:true})
  const ps=spawn('powershell.exe',['-NoProfile','-NonInteractive','-File',join(cwd,'tests','voice-dictionary.ps1'),'-Suite','http','-OutputDirectory',target],{cwd,stdio:['ignore','pipe','pipe'],windowsHide:true})
  ps.stdout.on('data',b=>process.stdout.write(b))
  ps.stderr.on('data',b=>process.stderr.write(b))
  const [code]=await once(ps,'exit')
  if(code!==0)throw Error('The voice test did not complete successfully. See the diagnostics above.')
  const after=await get('/api/version')
  assert.equal(after.version,before.version)
  const rec=JSON.parse(readFileSync(join(target,'voice-dictionary-http.json'),'utf8'))
  const data={start:before,end:after,endpoint:base+'/api/speech',fixture:'Windows Huihui 合成音频，仅验证 HTTP 原生识别。不使用麦克风、音响或桌面。',capability:cap,hashes:startDigest,summary:rec.summary,total:rec.total,failed:rec.failed}
  assert.deepEqual(digest(),startDigest,'Production files changed during test')
  writeFileSync(join(target,'voice-dictionary-isolation.json'),JSON.stringify(data,null,2),'utf8')
  assert.equal(rec.failed,0)
  console.log('HTTP checks complete. State version unchanged.',rec.total)
}finally{
  if(proc.exitCode===null&&proc.signalCode===null) {
    const exit=once(proc,'exit')
    proc.kill('SIGTERM')
    await exit
  }
}
