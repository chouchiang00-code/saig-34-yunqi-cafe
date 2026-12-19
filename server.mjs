import {createServer} from 'node:http'
import {readFileSync,existsSync} from 'node:fs'
import {join,dirname,extname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {pipeline} from 'node:stream/promises'
import {makeSpeechWorker} from './core/recognition.mjs'
import {present} from './core/store.mjs'
import {openDatabase} from './core/database.mjs'
import {logCsv} from './core/log-csv.mjs'
import metadata from './package.json' with {type:'json'}
const productVersion=metadata.version

const root=dirname(fileURLToPath(import.meta.url)), argv=process.argv.slice(2)
const requested=Number(argv.includes('--port')?argv[argv.indexOf('--port')+1]:process.env.PORT||9036)
if(!Number.isInteger(requested)||requested<1024||requested>65535) throw Error('请选择 1024 到 65535 之间的端口。')
// Match the Windows launcher's dedicated fallback ports. Never scan neighbouring ports.
const fallbackPorts=requested===9036?[10036,10136,10236]:[]
const ephemeral=argv.includes('--memory')
const seed=JSON.parse(readFileSync(join(root,'data','cafe34.json'),'utf8'))
const assets=new Map(['/index.html','/site.css','/app.mjs','/theme.mjs','/logs.mjs','/staff.mjs','/scheduler.mjs','/voice.mjs','/ui.mjs','/pcm.mjs','/mark.svg','/illustration.svg','/guide.html'].map(x=>[x,join(root,'web',x)]))
assets.set('/',join(root,'web','index.html'))
for (const n of ['clock','schedule','log-actions']) assets.set('/core/'+n+'.mjs',join(root,'core',n+'.mjs'))
const mime={'.mjs':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml'}
let database,port=requested,voiceBusy=false
const engine=makeSpeechWorker(root)
function probeSpeech() {
  return new Promise(resolve=>{
    if(process.platform!=='win32') return resolve({available:false})
    const p=spawn(join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'),
      ['-NoProfile','-NonInteractive','-File',join(root,'tools','speech.ps1'),'-Probe'],
      {stdio:['pipe','pipe','ignore'],windowsHide:true})
    let out=''
    p.stdout.setEncoding('utf8')
    p.stdout.on('data',chunk=>{if(out.length<4096)out+=chunk})
    p.stdin.on('error',()=>{})
    p.stdin.end()
    const time=setTimeout(()=>p.kill(),12000)
    p.on('error',()=>{ clearTimeout(time); resolve({available:false}) })
    p.on('close',()=>{
      clearTimeout(time)
      try {resolve(JSON.parse(out.replace(/^\uFEFF/,'').trim()))}
      catch {resolve({available:false})}
    })
  })
}
let capability
function allowedHost(raw) {return raw==='127.0.0.1:'+port||raw==='localhost:'+port}
async function readBody(req,max) {
  const chunks=[]; let n=0
  for await(const c of req){n+=c.length;if(n>max) throw Error('输入过长。');chunks.push(c)}
  return Buffer.concat(chunks)
}
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'; connect-src 'self'")
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  res.setHeader('Permissions-Policy','microphone=(self),camera=(),geolocation=()')
  function send(code,body) {
    res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'})
    res.end(JSON.stringify(body))
  }
  try {
    const host=req.headers.host
    if(!allowedHost(host)||req.headers.origin && req.headers.origin!=='http://'+host) return send(403,{error:'请从本机页面操作。'})
    const {pathname:path,searchParams}=new URL(req.url,'http://'+host)
    if(req.method==='GET') {
      if(path==='/api/state') return send(200,present(database.state))
      if(path==='/api/version') return send(200,{version:database.state.version,now:Date.now(),productVersion})
      if(path==='/api/logs'||path==='/api/logs.csv') {
        const site=req.headers['sec-fetch-site']
        if(site&&site!=='same-origin'&&site!=='none')return send(403,{error:'请从本机页面操作。'})
        try {
          if(path==='/api/logs')return send(200,database.logs(searchParams))
          const csv=logCsv(database,searchParams)
          res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="yunqi-logs.csv"'})
          await pipeline(csv,res)
          return
        } catch(err) {
          if(res.headersSent||res.destroyed)return res.destroy()
          return err instanceof RangeError?send(400,{error:err.message}):send(503,{error:'暂时无法读取操作日志。'})
        }
      }
      if(path==='/api/capabilities') {
        capability??=probeSpeech()
        const [native,mandarin]=await Promise.all([capability,engine.probe()])
        if(!native.available)capability=null
        const info={available:!!native.available||mandarin,engine:[mandarin?'Paraformer 中文':null,native.available?native.engine:null].filter(Boolean).join(' + '),native:!!native.available,mandarin,release:'3.0'}
        return send(200,info)
      }
      if(assets.has(path)) {
        const fn=assets.get(path)
        // Keep the offline handout usable and point the served guide to this instance.
        const buf=path==='/guide.html'
          ? readFileSync(fn,'utf8').replaceAll('http://127.0.0.1:9036/', 'http://'+host+'/')
          : readFileSync(fn)
        res.writeHead(200,{'Content-Type':mime[extname(fn)]+'; charset=utf-8'})
        return res.end(buf)
      }
    }
    if(req.method==='POST'&&path==='/api/command') {
      if (!req.headers['content-type']?.startsWith('application/json')) return send(415,{error:'需要 JSON 数据。'})
      const cmd=JSON.parse((await readBody(req,16384)).toString('utf8'))
      let result
      try {result=database.apply(cmd)}
      catch {return send(503,{error:'本机存储写入失败。请检查目录权限与剩余空间，本次更改没有生效。'})}
      if(result.error)return send(result.stale?409:422,result)
      return send(200,{...present(database.state),message:result.message})
    }
    if(req.method==='POST'&&path==='/api/speech') {
      if(req.headers['content-type']!=='application/octet-stream'||req.headers.origin!=='http://'+host) return send(403,{error:'请从本机工作台开启语音。'})
      const pcm=await readBody(req,224000)
      if(pcm.length<3200||pcm.length%2) return send(422,{error:'没有听清，请再说一遍。'})
      if(voiceBusy) return send(429,{error:'本机正在识别另一条指令，请稍后重试。'})
      voiceBusy=true
      try {
        const answer=await engine.recognize(pcm)
        if(answer.available===false) return send(503,{error:'本机中文识别未启动，请完整解压语音增强版，或先使用页面按键。'})
        return send(200,answer)
      } finally { pcm.fill(0); voiceBusy=false }
    }
    send(404,{error:'未找到页面。'})
  } catch(err) {
    if (!res.headersSent&&!res.destroyed) send(400,{error:'无法处理这次输入，请检查格式后重试。'})
  }
})
server.on('error',e=>{
  if (e.code==='EADDRINUSE' && fallbackPorts.length) {
    console.log('端口 '+port+' 已使用，保留原有服务。')
    port=fallbackPorts.shift();server.listen(port,'127.0.0.1');return
  }
  console.error('无法启用端口 '+port+'，请用 node server.mjs --port 其他空闲端口 重试。');process.exitCode=1
})
server.once('close',()=>{database?.close();engine.close()})
server.on('listening',()=>{
  try {
    database=openDatabase({directory:join(root,'runtime'),port,seed,memory:ephemeral})
  } catch {
    console.error('无法打开本机数据库。请检查目录写入权限和剩余空间，并保留 runtime 下的原文件。')
    server.close();process.exitCode=1;return
  }
  const url='http://127.0.0.1:'+port+'/'
  console.log('云栖咖啡 · '+productVersion+'  '+url+'  '+(ephemeral?'临时测试':'本机演示')+'  Ctrl+C 退出')
  if(argv.includes('--open') && process.platform==='win32') {
    const dest=url+'#staff'
    const dirs=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
    const browser=['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe'].flatMap(exe=>dirs.map(dir=>join(dir,exe))).find(f=>existsSync(f))
    const b=spawn(browser||'explorer.exe',browser?['--new-window',dest]:[dest],{detached:true,stdio:'ignore',windowsHide:true})
    b.on('error',()=>console.log('请在浏览器打开 '+url)); b.unref()
  }
})
server.listen(port,'127.0.0.1')
