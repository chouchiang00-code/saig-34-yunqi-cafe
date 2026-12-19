import {test} from 'node:test'
import assert from 'node:assert/strict'
import {resolveIntent} from '../core/intent.mjs'
import {prepareAudio} from '../core/audio.mjs'
const match=token=>({token,reason:'matched',confidence:.99})
const miss={token:'ignore',reason:'unclear',confidence:0}
test('Windows 未能听清时，中文全句仍可独立查班',()=>{
 for(const text of ['查看今日班次','查看 今日 班次。','我今天几点上班','今天上什么班','查看班次','帮我看看今天的班次','今天有班吗','查询今天的排班','今天有没有班']){
  assert.equal(resolveIntent(text,miss).token,'today',text)
 }
})
test('否定、日期冲突、疑问和拼接口令不能使相同动作得到确认',()=>{
 for(const text of ['我不想确认下岗','先别确认下岗','确认下岗吗','确认下岗以后怎么办','我还没确认下岗','不要确认下岗','确认下岗确认下岗','上岗，确认下岗','上周确认下岗','确认下岗的时间']){
  assert.equal(resolveIntent(text,match('confirm-finish')).token,'ignore',text)
 }
 for(const text of ['查看明天的班次','不要查看今日班次','今天不上班','查看下周班次','查看昨天的班次'])assert.equal(resolveIntent(text,match('today')).token,'ignore',text)
})
test('确认要求完整对应，不能从同音字、残句或其他动作推断',()=>{
 for(const [text,token] of [['确认下岗','confirm-finish'],['确认上岗','confirm-start'],['确认继续','confirm-resume'],['确认暂停','confirm-pause'],['确认打卡','confirm-train']]){
  assert.equal(resolveIntent(text,match(token)).token,token)
  assert.equal(resolveIntent(text,match('today')).token,'ignore')
  assert.equal(resolveIntent(text,miss).token,'ignore')
  assert.equal(resolveIntent(text.slice(1),match(token)).token,'ignore')
 }
 assert.equal(resolveIntent('确认夏岗',match('confirm-finish')).token,'ignore')
 assert.equal(resolveIntent('确认下岗',match('confirm-start')).token,'ignore')
 assert.equal(resolveIntent('选择员工二十一号',match('employee-E11')).token,'ignore')
})
test('单引擎降级、静音和未知系统口令',()=>{
 assert.equal(resolveIntent(null,match('today')).token,'today')
 assert.equal(resolveIntent('查看今日班次',{available:false}).token,'today')
 assert.equal(resolveIntent(null,{available:false}).available,false)
 assert.equal(resolveIntent(null,match('unknown')).token,'ignore')
 const pcm=Buffer.alloc(32000)
 const q=prepareAudio(pcm)
 assert.equal(q.warning,'silent')
 assert.equal(resolveIntent('查看今日班次',match('today'),q.warning).token,'ignore')
})
test('不把任意转写或输入原句返回给浏览器',()=>{
 const text='我在喝咖啡，想要一杯牛奶'
 const a=resolveIntent(text,miss)
 assert.equal(a.token,'ignore')
 assert(!JSON.stringify(a).includes(text))
})

