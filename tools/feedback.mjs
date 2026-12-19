// Pure reply planning. All spoken quantities are derived from the selected employee,
// the returned ledger or the live schedule. These words contain no employee records.
const replyText={
 preview:'你好，我是云栖。你可以问我，今天上什么班？',
 enabled:'语音反馈已开启。', repeat:'我再说一遍。', noToday:'今天没有排班。', noWeek:'本周没有排班。',
 more:'其余班次请查看本周班表。', next:'下一班，', select:'已切换到', dayShifts:'您的班次是，', weekShifts:'本周的班次是，',
 stamp:'已完成培训打卡，现在可以上岗了。', started:'已上岗，开始计时。', paused:'已暂停，休息时间不计费。', resumed:'已继续计时。', finished:'已下岗。', paid:'本次结算金额为，', earning:'预计金额为，', elapsed:'实际工作时间，', resting:'已休息，',
 waitTrain:'请先完成线上培训打卡，再上岗。', doneTrain:'培训已经完成。', openTrain:'请先说，开始培训，阅读课程。', working:'正在计时。', rest:'正在休息。', idle:'当前没有上岗记录。', already:'已经上岗，请勿重复操作。', alreadyPaused:'计时已经暂停。', alreadyWorking:'正在计时，无需继续。', mismatch:'没有匹配的待确认操作，状态没有改变。', failed:'操作没有确认成功，请核对工作台记录。', notReady:'工作台暂时不可用，请稍后重试。',
 askTrain:'准备培训打卡。请说，确认打卡，或取消。', askStart:'准备上岗。请说，确认上岗，或取消。', askPause:'准备暂停计时。请说，确认暂停，或取消。', askResume:'准备继续计时。请说，确认继续，或取消。', askFinish:'准备下岗结算。请说，确认下岗，或取消。',
 tapTrain:'培训打卡尚未执行。请点确认打卡，或重新开始说话。', tapStart:'尚未上岗。请点确认上岗，或重新开始说话。', tapPause:'尚未暂停。请点确认暂停，或重新开始说话。', tapResume:'尚未继续。请点确认继续，或重新开始说话。', tapFinish:'尚未下岗。请点确认下岗，或重新开始说话。',
 cancel:'操作已取消，状态没有改变。', stop:'语音已停止。', expired:'确认超时，操作已取消。', timeout:'本次语音已结束，麦克风已关闭。',
 ignored:'我没听清。没有执行任何操作。请再说一次。', weak:'声音有点轻，请靠近麦克风再说一次。', noise:'背景声较大，请在安静处重试。', loud:'声音太大，请离麦克风稍远一点。', negative:'没有执行任何操作。请核对口令。', question:'这是提问，没有执行任何操作。', day:'请说，查看今日班次，或查看本周班次。', retryConfirm:'没听清确认口令，请重新发起操作。', partial:'没有听完整，请试试整句说话。', unknownEmployee:'员工编号不明确，请选择一至二十号。', denied:'请先在浏览器里允许使用麦克风。', noMic:'没有可用的麦克风，请检查输入设备。', disconnected:'麦克风已断开。', service:'语音识别暂时不可用，请用页面按钮。', testOk:'已经检测到麦克风输入。', testSilent:'没有检测到明显声音，请检查麦克风。',
 lesson1:'开工前，先检查。确认网络、耳机和设备连接正常，核对今天的班次。',lesson2:'接待时，请先问候。复述顾客需求。不确定时，请现场同事协助，不收集私人信息。',lesson3:'离开前，做好交接。暂离请先暂停计时。确认交接完成，再下岗并核对工时。',
 help:'口令表已展开。可以说，查看今日班次，查看工时，或停止语音。', large:'已放大文字和控件。', normal:'已恢复标准字号。', staff:'已打开我的工作台。', ledger:'已打开工时结算。', covered:'本周已排，', gaps:'待补，', full:'所有班次都已排满。', checked:'已校验，', violations:'时段违规，',
 yuan:'元', jiao:'角', fen:'分', hour:'小时', minute:'分钟', second:'秒', point:'点', half:'半', until:'到', person:'人', count:'人次', item:'项', thousand:'千', hundred:'百', wan:'万', yi:'亿', ten:'十'
}
const replyDigits='零一二三四五六七八九'
function twoDigits(n){
  if(n<10)return replyDigits[n]
  return (n<20?'':replyDigits[Math.floor(n/10)])+'十'+(n%10===0?'':replyDigits[n%10])
}
for(let n=0;n<100;n++)replyText['n'+n]=twoDigits(n)
for(let n=1;n<=20;n++)replyText['emp'+n]='员工'+twoDigits(n)+'号，'
for(let n=0;n<=24;n++)replyText['h'+n]=twoDigits(n)+'点'
for(let n=1;n<60;n++)replyText['m'+n]=(n<10?'零':'')+twoDigits(n)+'分'
for(let n=1;n<=7;n++){
  replyText['weekday'+n]='周'+' 一二三四五六日'[n]+'，'
  replyText['today'+n]='今天是周'+' 一二三四五六日'[n]+'。'
}
export function feedbackVocabulary(){return {...replyText}}
function countWords(n){
  if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid number')
  if(n<100)return ['n'+n]
  const [base,unit]=n>=1e8?[1e8,'yi']:n>=1e4?[1e4,'wan']:n>=1000?[1000,'thousand']:[100,'hundred']
  const rest=n%base
  const tens=base===100&&rest>=10&&rest<20
  return [...countWords(Math.floor(n/base)),unit,...(rest?[...(rest<base/10?['n0']:[]),...(tens?['n1']:[]),...countWords(rest)]:[])]
}
function durationWords(seconds){
  const h=Math.floor(seconds/3600),m=Math.floor(seconds/60)%60,s=seconds%60
  return [...(h?[...countWords(h),'hour']:[]),...(m?[...countWords(m),'minute']:[]),...(s||(!h&&!m)?[...countWords(s),'second']:[])]
}
function moneyWords(fen){
  const a=Math.floor(fen/100),b=Math.floor(fen/10)%10,c=fen%10
  return [...countWords(a),'yuan',...(b?['n'+b,'jiao']:[]),...(c?[...(a&&!b?['n0']:[]),'n'+c,'fen']:[])]
}
function shiftTime(text){
  const [hour,minute]=text.split(':').map(Number)
  return ['h'+hour,...(minute?[minute===30?'half':'m'+minute]:[])]
}
const retryVoices={silent:'weak',quiet:'weak',background:'noise',clipped:'loud',partial:'partial',negative:'negative',question:'question','other-day':'day',employee:'unknownEmployee',confirmation:'retryConfirm','possible-today':'day',uncertain:'partial'}
const warningVoices={
 '请先完成线上培训打卡。':'waitTrain','培训已经完成。':'doneTrain','请先说开始培训，阅读课程。':'openTrain','已经上岗，请勿重复操作。':'already','当前没有上岗记录。':'idle','已暂停计时。':'alreadyPaused','正在计时，无需继续。':'alreadyWorking'
}
export function composeFeedback(kind,ctx={}){
  const {person:s,reason,action,error,manual,audit}=ctx
  const emp=s?.identity?'emp'+Number(s.identity.slice(1)):null
  let words=[]
  if(error)words=[warningVoices[error]||'failed']
  else if(kind==='ignore')words=[retryVoices[reason]||'ignored']
  else if(kind==='lesson')words=['lesson1','lesson2','lesson3']
  else if(kind==='pending')words=[emp,(manual?'tap':'ask')+action[0].toUpperCase()+action.slice(1)]
  else if(kind==='today'||kind==='week'||kind==='employee'){
    const week=kind==='week',shifts=week?s.shifts:s.today
    words=[...(kind==='employee'?['select']:[]),emp,...(week?[]:['today'+s.date.day])]
    if(!shifts.length)words.push(week?'noWeek':'noToday')
    else{
      words.push(week?'weekShifts':'dayShifts')
      for(const [i,slot] of shifts.slice(0,3).entries()){
        if(i)words.push('next')
        if(week)words.push('weekday'+slot.day)
        words.push(...shiftTime(slot.start),'until',...shiftTime(slot.end))
      }
      if(shifts.length>3)words.push('more')
    }
  }else if(kind==='time'){
    const t=s.timing
    words=[emp,({working:'working',paused:'rest',idle:'idle'})[t.state]||'idle','elapsed',...durationWords(t.seconds),'resting',...durationWords(t.rest),'earning',...moneyWords(t.fen)]
  }else if(kind==='success'){
    words=[emp,({train:'stamp',start:'started',pause:'paused',resume:'resumed',finish:'finished'})[action]]
    if(action==='finish'&&s?.last)words.push('elapsed',...durationWords(s.last.seconds),'paid',...moneyWords(s.last.fen))
  }else if(kind==='gaps'||kind==='schedule'||kind==='audit'){
    if(kind==='audit')words=['checked',...countWords(audit.people.length),'person','violations',...countWords(audit.errors.length),'item']
    else words=[...(kind==='schedule'?['covered',...countWords(audit.covered),'count']:[]),...(audit.missing?['gaps',...countWords(audit.missing),'count']:['full'])]
  }else words=[kind]
  words=words.filter(Boolean)
  if(!words.length||words.some(w=>!Object.hasOwn(replyText,w)))throw Error('Unknown spoken reply')
  const text=words.map(k=>replyText[k]).join('').replace(/([点分秒元角半项次])(?=周|下一班|已休息|本次结算|预计金额|待补|所有班次|其余班次)/gu,'$1。').replace(/人时段违规/g,'人。时段违规').replace(/[，。]?$/u,'。').replace(/([！？])。$/u,'$1')
  return {words,text}
}
