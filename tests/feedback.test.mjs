import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {composeFeedback,feedbackVocabulary} from '../tools/feedback.mjs'
const person={identity:'E04',date:{day:5},today:[],shifts:[],timing:{state:'paused',seconds:3300,rest:900,fen:2200}}
test('offline lexicon and every synthesized audio unit are present',()=>{
  const src=readFileSync(new URL('../web/voice.mjs',import.meta.url),'utf8')
  const entries=JSON.parse(src.slice(src.lastIndexOf('const spokenUnits=')+'const spokenUnits='.length))
  assert.deepEqual(Object.keys(entries),Object.keys(feedbackVocabulary()))
  for(const [key,value] of Object.entries(entries))assert(Buffer.from(value,'base64').length>300,key)
})
test('feedback follows current employee, weekday and non-round start/end times',()=>{
  assert.equal(composeFeedback('today',{person}).text,'员工四号，今天是周五。今天没有排班。')
  const today=[{day:5,start:'09:05',end:'12:30'}]
  const next={...person,identity:'E20',today,shifts:today}
  assert.match(composeFeedback('today',{person:next}).text,/员工二十号.+九点零五分到十二点半/)
  for(let h=0;h<24;h++)for(let m=0;m<60;m++){
    today[0].start=h+':'+m
    assert(!composeFeedback('week',{person:next}).text.includes('undefined'))
  }
})
test('pending, failed and committed actions have separate speech',()=>{
  for(const action of ['train','start','pause','resume','finish']){
    const text=composeFeedback('pending',{person,action}).text
    assert(text.includes('请说')&&text.includes('或取消'))
    assert.notEqual(text,composeFeedback('success',{person,action}).text)
    assert(composeFeedback('pending',{person,action,manual:true}).text.includes('请点'))
  }
  assert.match(composeFeedback('failed').text,/没有确认成功/)
  for(const reason of ['negative','question','unmatched']){
    const notice=composeFeedback('ignore',{reason}).text
    assert.match(notice,/没有执行任何操作/)
    assert.doesNotMatch(notice,/未执行|会执行/)
  }
  assert.match(composeFeedback('ignore',{reason:'partial'}).text,/整句说话/)
})
test('duration, rest and amount are computed from the supplied record',()=>{
  const current=composeFeedback('time',{person}).text
  assert.match(current,/五十五分钟.*已休息.*十五分钟.*二十二元/)
  const receipt=(seconds,fen)=>composeFeedback('success',{person:{...person,last:{seconds,fen}},action:'finish'}).text
  assert.match(receipt(3661,12205),/一小时一分钟一秒.*一百二十二元零五分/)
  assert.match(receipt(13,9),/十三秒.*零元九分/)
  assert.match(receipt(0,0),/零秒.*零元/)
})
test('schedule and audit read actual counts',()=>{
  const audit={covered:39,missing:1,people:Array(20),errors:[]}
  assert.match(composeFeedback('schedule',{audit}).text,/三十九人次.*一人次/)
  assert.match(composeFeedback('audit',{audit}).text,/二十人.*零项/)
  assert.match(composeFeedback('gaps',{audit:{...audit,missing:0}}).text,/已排满/)
})
