// One charge per completed session. Money is always computed as integral fen.
export function toFen(text) {
  if(typeof text!=='string'||!/^\d{1,5}(?:\.\d{1,2})?$/.test(text)) throw Error('时薪请填写不超过两位小数的金额。')
  const [yuan,fraction='']=text.split('.')
  const v=Number(yuan)*100+Number(fraction.padEnd(2,'0'))
  if (v<1) throw Error('示例时薪必须大于零。')
  return v
}
export function cents(netSeconds,rateFen) {
  if (![netSeconds,rateFen].every(n=>Number.isSafeInteger(n)&&n>=0)) throw Error('时长或时薪无效。')
  return Number((BigInt(netSeconds)*BigInt(rateFen)+1800n)/3600n)
}
export function money(fen) { return Math.floor(fen/100)+'.'+String(fen%100).padStart(2,'0') }
export function hms(seconds) {
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}
export const verbs={start:'上岗',pause:'暂停',resume:'继续',finish:'下岗'}
export const phase=events=>({start:'working',resume:'working',pause:'paused',finish:'done'})[events?.at(-1)?.kind]||'idle'
const allowed={idle:['start'],working:['pause','finish'],paused:['resume','finish'],done:[]}
export function record(events,kind,at) {
  if(!allowed[phase(events)].includes(kind)) throw Error('该操作与当前上岗状态不符，请核对后重试。')
  if(!Number.isSafeInteger(at) || at<0 || (events.length && events.at(-1).at>at)) throw Error('时间顺序有误，请检查设备时钟。')
  events.push({kind,at})
}
export function measure(events,rateFen,now=Date.now()) {
  const spans=[], active=phase(events)
  let workMs=0, pauseMs=0
  for(let i=0;i<events.length;i++) {
    const {kind,at}=events[i]
    if (kind==='finish') break
    const to=events[i+1]?.at??Math.max(now,at), ms=to-at
    const resting=kind==='pause'
    if(resting) pauseMs+=ms
    else workMs+=ms
    spans.push({kind:resting?'休息':'工作',from:at,to,ms,open:i===events.length-1})
  }
  // Round down once on total net milliseconds, never per segment.
  const seconds=Math.floor(workMs/1000)
  return {spans,workMs,pauseMs,seconds,rest:Math.floor(pauseMs/1000),gross:Math.floor((workMs+pauseMs)/1000),fen:cents(seconds,rateFen),state:active}
}
export function parseClock(text) {
  if(typeof text!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(text)) throw Error('请用 24 小时制填写时间，精确到秒。')
  const [h,m,s=0]=text.split(':').map(Number)
  return (h*3600+m*60+s)*1000
}
// Explicit next-day switches prevent a typo being interpreted as an overnight shift.
export function historical({start,finish,overnight,breaks,rate}) {
  const from=parseClock(start), to=parseClock(finish)+(overnight?86400000:0)
  if(to<=from || to>from+86400000) throw Error('下岗要晚于上岗，跨日请勾选次日。单次核算最多 24 小时。')
  const events=[]
  record(events,'start',from)
  for (const p of breaks) {
    const pause=parseClock(p.start)+(p.startNext?86400000:0), resume=parseClock(p.end)+(p.endNext?86400000:0)
    if(pause<events.at(-1).at||resume<=pause||resume>to) throw Error('休息需在班内按先后顺序填写，且不能重叠。跨日请勾选次日。')
    record(events,'pause',pause);record(events,'resume',resume)
  }
  record(events,'finish',to)
  const rateFen=toFen(rate)
  return {events,rateFen,...measure(events,rateFen)}
}