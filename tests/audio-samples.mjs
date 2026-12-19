import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {strict as assert} from 'node:assert'
export function syntheticSamples(path){
  const result=path?null:spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File',fileURLToPath(new URL('./voices.ps1',import.meta.url))],{windowsHide:true,encoding:'utf8',maxBuffer:64*1024*1024})
  if(result?.status)throw Error(result.stderr)
  const raw=path?readFileSync(path,'utf8'):result.stdout
  return raw.replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(line=>{
    const {voice,text,wave}=JSON.parse(line), w=Buffer.from(wave,'base64')
    assert.equal(w.toString('ascii',0,4),'RIFF')
    assert.equal(w.readUInt32LE(24),16000)
    assert.equal(w.readUInt16LE(22),1)
    assert.equal(w.readUInt16LE(34),16)
    let i=12
    while(i<w.length-8&&w.toString('ascii',i,i+4)!=='data'){const n=w.readUInt32LE(i+4);i+=8+n+(n%2)}
    assert.ok(i<w.length-8)
    return {voice,text,pcm:w.subarray(i+8,i+8+w.readUInt32LE(i+4))}
  })
}
export function variation(input,style){
  if(style==='clean')return Buffer.from(input)
  const a=new Int16Array(input.buffer,input.byteOffset,input.length/2)
  let seed=19034
  function rand(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296-.5}
  const rate=style==='slow'?.87:style==='fast'?1.14:1
  const out=Buffer.alloc(2*(Math.ceil(a.length/rate)+12480))
  for(let i=0;i<out.length/2;i++){
    const t=(i-4800)*rate,j=Math.floor(t)
    let s=(a[j]||0)*(j+1-t)+(a[j+1]||0)*(t-j)
    if(style==='quiet')s*=.032
    if(style==='hiss')s=s*.48+rand()*950
    if(style==='echo')s=s*.65+.26*(a[j-1600]||0)+.15*(a[j-2900]||0)
    if(style==='hum')s=s*.42+800*Math.sin(i*Math.PI/80)+rand()*130
    if(style==='room')s=s*.48+rand()*460+(i>1200&&i<3500?Math.sin(i*.083)*3600:0)
    out.writeInt16LE(Math.max(-32768,Math.min(32767,Math.round(s))),i*2)
  }
  return out
}
