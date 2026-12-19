import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {syntheticSamples,variation} from './audio-samples.mjs'
import {makeSpeechWorker} from '../core/recognition.mjs'
import {evidence} from './service.mjs'
const root=dirname(dirname(fileURLToPath(import.meta.url)))
const dict=JSON.parse(readFileSync(join(root,'data','phrases.json'),'utf8'))
const engine=makeSpeechWorker(root)
const rows=syntheticSamples()
const voices=[...new Set(rows.map(r=>r.voice))]
const cases=[],reject=new Set(['不要上岗','不要确认下岗','不要查看今日班次','今天的天气怎么样','查看今日班次以后怎么办','确认下岗以后应该注意哪些事项','我没说确认上岗','我在喝咖啡','不要继续','我不想暂停','选择员工二十一号','确认下岗吗','我还没确认下岗','先别确认打卡','查看明天的班次','今天不上班','我今天不想上班'])
const digest=file=>createHash('sha256').update(readFileSync(join(root,file))).digest('hex')
const filenames=['speech/model.int8.onnx','data/phrases.json','core/intent.mjs','core/recognition.mjs','core/audio.mjs','tools/speech.ps1','tests/voices.ps1','tests/audio-samples.mjs']
const modes={clean:'原始合成语音',quiet:'振幅降至 3.2%',hum:'100 Hz 低频干扰',room:'句首前短噪声与底噪',echo:'100 / 181 毫秒反射',slow:'0.87 倍速重采样',fast:'1.14 倍速重采样',hiss:'混入宽带噪声'}
const report={at:new Date().toISOString(),mode:'Windows 本机合成普通话 PCM，按原生产接口调用两个离线引擎。只有测试词表，未接入真实麦克风和扬声器。',voices,modes,hashes:Object.fromEntries(filenames.map(f=>[f,digest(f)])),cases}
try{
  assert(voices.length>0)
  assert(await engine.probe())
  for(const style of Object.keys(modes)){
    for(const {voice,text,pcm} of rows){
      if(style!=='clean'&&text!=='查看今日班次')continue
      const input=variation(pcm,style)
      const start=Date.now()
      const answer=await engine.recognize(input)
      assert.equal('text' in answer,false)
      const expect=reject.has(text)?'ignore':dict[text]
      assert(expect,text)
      cases.push({voice,text,style,expect,...answer,ms:Date.now()-start,ok:answer.token===expect})
    }
  }
  const table=cases.filter(c=>c.text==='查看今日班次'),rejections=cases.filter(c=>c.expect==='ignore')
  report.total=cases.length;report.failed=cases.filter(c=>!c.ok).length
  report.target={total:table.length,passed:table.filter(c=>c.ok).length}
  report.rejections={total:rejections.length,passed:rejections.filter(c=>c.ok).length}
  report.status=report.failed?'未达标':'通过'
  console.log({voices,target:report.target,rejected:report.rejections,total:report.total,failed:report.failed})
  if(report.failed)console.log(cases.filter(c=>!c.ok))
  assert.equal(report.failed,0)
}finally{engine.close();evidence('22_多音色与回声对照.json',report)}
