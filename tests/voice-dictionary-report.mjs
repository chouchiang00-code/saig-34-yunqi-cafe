import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {readFileSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
const root=dirname(dirname(fileURLToPath(import.meta.url)))
const dir=resolve(process.argv[2]||join(root,'_working','voice-dictionary'))
const readJson=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const hash=path=>createHash('sha256').update(readFileSync(join(root,path))).digest('hex').toUpperCase()
const dictionary=readJson(join(root,'data/phrases.json'))
const suite=name=>readJson(join(dir,'voice-dictionary-'+name+'.json'))
const normal=suite('all'), extra=suite('stress'), guards=suite('guards'), http=suite('http'), isolation=suite('isolation')
for(const s of [normal,extra,guards,http]){
  assert.equal(s.speechSha256,hash('tools/speech.ps1'))
  assert.equal(s.dictionarySha256,hash('data/phrases.json'))
  assert.equal(s.status,'通过')
  assert.equal(s.failed,0)
  assert.equal(s.total,s.steps.length)
  assert(s.steps.every(t=>t.expected.includes(t.actual)))
}
assert.equal(normal.total,113)
assert.equal(extra.total,226)
assert.equal(guards.total,147)
assert.equal(http.total,113)
assert.equal(isolation.start.version,isolation.end.version)
assert.equal(isolation.hashes.recognizer.toUpperCase(),normal.speechSha256)
assert.equal(isolation.hashes.dictionary.toUpperCase(),normal.dictionarySha256)
const actionable=Object.entries(dictionary).filter(([_,intent])=>intent!=='ignore')
assert.equal(actionable.length,73)
for(const [phrase,token] of actionable){
  assert(normal.steps.some(s=>s.phrase===phrase&&s.actual===token),phrase)
  assert(http.steps.some(s=>s.phrase===phrase&&s.actual===token),phrase)
}
const all=[normal,extra,guards,http].flatMap(s=>s.steps)
const httpTimes=http.steps.map(s=>s.milliseconds).sort((a,b)=>a-b)
const median=httpTimes[Math.floor(httpTimes.length/2)]
const report={
  tested:new Date().toISOString(),
  environment:{engine:http.engine,synthesizer:http.synthesizer,endpoint:isolation.endpoint,serverState:[isolation.start.version,isolation.end.version]},
  hashes:isolation.hashes,
  scope:'本机合成 PCM 输入。未打开桌面、真实麦克风、扬声器或讲述人。仅验证词表、识别与防误触，未替代真实设备或真人操作。',
  actions:actionable.length,
  userPhrases:actionable.map(([phrase,intent])=>({phrase,intent})),
  suites:[normal,extra,guards,http].map(s=>({name:s.suite,method:s.method,rows:s.total,summary:s.summary,failures:s.failed})),
  totalExecutions:all.length,distinctPhrases:new Set(all.map(s=>s.phrase)).size,failures:all.filter(s=>s.status!=='通过').length,
  httpMilliseconds:{minimum:httpTimes[0],median,p95:httpTimes[Math.floor(httpTimes.length*.95)],maximum:httpTimes.at(-1)},
  note:'报告中的执行数包含相同句子的多种语速与接口复测，不代表独立真人样本数量。置信值为语音引擎输出，审批以单独业务确认和状态校验为准。'
}
writeFileSync(join(dir,'voice-dictionary-report.json'),JSON.stringify(report,null,2),'utf8')
console.log(JSON.stringify({actions:report.actions,totalExecutions:report.totalExecutions,distinctPhrases:report.distinctPhrases,failed:report.failures,ms:report.httpMilliseconds}))
