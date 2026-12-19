import {readFileSync} from 'node:fs'
const dict=JSON.parse(readFileSync(new URL('../data/phrases.json',import.meta.url),'utf8'))
const known=new Set(Object.values(dict))
const changes=new Set(['train','start','pause','resume','finish'])
const readOnly=new Set(['today','time','week','schedule','staff','ledger','audit','large','normal','lesson','help','gaps'])
const denial=/不要|不用|不想|别|不|没有|没|取消|禁止|拒绝|停止操作|不能|莫要|勿|甭/
const otherDay=/明[日天早晚]|后天|昨[日天晚]|前天|上[个一]?[周星期]|下[个一]?[周星期]|[周礼拜星期][一二三四五六日天]/
const detail=/以后|之后|如何|为什么|什么意|怎么|是不是|可不可以|能不能|说过|了吗|[吗嘛呢吧么啊呀]$/
const today=/^(?:麻烦|请)?(?:帮我|给我|为我|替我)?(?:我想|我要)?(?:查[看询下]?|看[看下]?|查一查|看一看|告诉我|打开|读一下|说一下)?(?:一下)?(?:我的?)?今[日天](?:我的?)?(?:的)?(?:排班(?:情况|安排|表)?|班次(?:安排|表)?|有什么班(?:次)?|有没有班(?:次)?|有班(?:吗|嘛)?|上什么班|要上什么班|几点(?:钟)?上班|什么时候上班|上班时间|有排班吗|上班吗)(?:好吗|可以吗|吗|呢)?$/
const shortToday=/^(?:请)?(?:帮我)?(?:查[看询]?|看[看下]?)(?:一下)?(?:我的)?班次$/
const soundedToday=/^(?:请)?(?:帮我)?(?:查[看询]|察看|叉看|查看下)(?:一下)?(?:我[的得])?今[日天][的得]?[班般斑搬半][次刺赐词此]$/
const soundedWeek=/^(?:请)?(?:帮我)?(?:查看|查询|看看)(?:一下)?(?:我[的得])?(?:本周|这周)[的得]?[班般斑搬半][次刺赐词此]$/
const extra=new Map([
  ['我有班吗','today'],['我今天有排班吗','today'],['今天轮到我上班吗','today'],['查班','today'],['查班次','today'],
  ['这周的班次','week'],['查看本周的班次','week'],['查询本周排班','week'],['本周排班','week'],['本周班次','week'],
  ['查看我的工时','time'],['查询工时','time'],['工时查询','time'],['现在工时多少','time'],['查看工资','time'],
  ['看一下排班','schedule'],['查看排班表','schedule'],['打开排班管理','schedule'],['回到工作台','staff'],
  ['参加培训','lesson'],['查看培训','lesson'],['开始学习','lesson'],['显示语音帮助','help'],['关闭麦克风','stop'],
  ['停止收音','stop'],['停止语控','stop'],['取消确认','cancel'],['取消打卡','cancel']
])
const reject=(reason,native)=>({token:'ignore',reason,confidence:native?.confidence??null})
const ok=(token,source,native)=>({token,reason:'matched',source,confidence:native?.token===token?native.confidence:null})
function query(text){
  if(today.test(text)||shortToday.test(text)||soundedToday.test(text))return 'today'
  if(soundedWeek.test(text))return 'week'
  return extra.get(text)
}
// Match the whole utterance. Date changes, negations and longer questions must
// never turn into a clock command or be silently answered as today's schedule.
export function resolveIntent(raw,native,warning=''){
  const fallback=native?.available!==false&&known.has(native?.token)?native.token:'ignore'
  if(warning==='silent')return reject('silent',native)
  if(raw===null){
    if(native?.available===false)return {token:'ignore',available:false}
    if(fallback!=='ignore')return ok(fallback,'windows',native)
    return reject(warning||native?.reason||'unclear',native)
  }
  const text=raw.normalize('NFKC').replace(/[\s，,。.!！、？?～~]/gu,'')
  const exact=Object.hasOwn(dict,text)?dict[text]:undefined
  const inferred=exact||query(text)
  if(inferred==='cancel'||inferred==='stop')return ok(inferred,'mandarin',native)
  if(denial.test(text.replace('有没有班','有班')))return reject('negative',native)
  if(otherDay.test(text))return reject('other-day',native)
  if(inferred==='ignore')return reject('unmatched',native)
  if(inferred&&readOnly.has(inferred)){
    if(native?.reason==='negative'&&!exact)return reject('negative',native)
    return ok(inferred,inferred===fallback?'both':'mandarin',native)
  }
  if(fallback==='today'&&/^今天有.{1,2}[吗嘛马]$/.test(text)&&native.confidence>=.89)
    return ok('today','windows',native)
  if(detail.test(text))return reject('question',native)
  if(['question','negative','employee'].includes(native?.reason))return reject(native.reason,native)
  if(exact?.startsWith('confirm-')){
    // No fuzzy matching for commits. If the grammar engine is present,
    // keep its high-confidence, whole-phrase guard as a second check.
    if(native?.available===false||fallback===exact)return ok(exact,fallback===exact?'both':'mandarin',native)
    return reject('confirmation',native)
  }
  if(exact?.startsWith('employee-')){
    if(fallback.startsWith('employee-')&&fallback!==exact)return reject('employee',native)
    return ok(exact,exact===fallback?'both':'mandarin',native)
  }
  if(exact&&changes.has(exact)){
    if(changes.has(fallback)&&fallback!==exact)return reject('uncertain',native)
    return ok(exact,exact===fallback?'both':'mandarin',native)
  }
  if(text.includes('确认')||fallback.startsWith('confirm-'))return reject('confirmation',native)
  if(text.startsWith('选择员工')&&/号$/.test(text)&&!/^选择员工(?:[一二三四五六七八九]|十[一二三四五六七八九]?|二十)号$/.test(text))return reject('employee',native)
  // A strong restricted grammar can disambiguate short homophones. It may
  // only propose a change here. It never supplies a confirmation.
  if(fallback!=='ignore'&&native?.confidence>=.74){
    if(fallback==='cancel'||fallback==='stop')return ok(fallback,'windows',native)
    const variants=Object.keys(dict).filter(x=>dict[x]===fallback)
    if(text.length&&variants.some(x=>x.length===text.length)&&!fallback.startsWith('employee-')){
      if(changes.has(fallback)&&text.length<=4)return ok(fallback,'windows',native)
      if(readOnly.has(fallback))return ok(fallback,'windows',native)
    }
    if(fallback.startsWith('employee-')&&/^选[择泽]员[工公].{1,2}号$/.test(text))return ok(fallback,'windows',native)
  }
  if(native?.candidate==='today'||/[班般斑][次刺词]/.test(text))return reject('possible-today',native)
  return reject(warning||(['partial','uncertain'].includes(native?.reason)?native.reason:'unmatched'),native)
}
