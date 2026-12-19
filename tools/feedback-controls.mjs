// Output-only feedback. Replaying never resubmits an action or asks for audio.
let feedbackPlayer,previousReply=null,feedbackError='',nowSpeaking=''
function readPref(key,fallback){
  try{return localStorage.getItem('cafe34.'+key)??fallback}catch{return fallback}
}
function savePref(key,value){try{localStorage.setItem('cafe34.'+key,value)}catch{}}
function feedbackMarkup(){
  return '<div class="feedback-box">'+
    '<div class="feedback-bar"><label class="check"><input type="checkbox" id="voice-speak" checked>语音反馈</label>'+
    '<button type="button" id="feedback-preview" class="text-button">'+icon('audio')+'试听</button>'+
    '<button type="button" id="feedback-replay" class="text-button" disabled>再听一次</button>'+
    '<button type="button" id="feedback-stop" class="text-button" hidden>'+icon('stop')+'停止播报</button></div>'+
    '<p id="feedback-status" aria-live="off"></p></div>'
}
function feedbackSettings(){
  return '<div class="feedback-choices"><label class="device-field">播报声音<select id="feedback-voice"><option value="">内置普通话</option></select></label>'+
    '<label class="device-field">播报语速<select id="feedback-rate"><option value="0.88">慢速</option><option value="1" selected>标准</option><option value="1.12">稍快</option></select></label></div>'+
    '<p>默认自动播报，试听无需麦克风。使用讲述人时可取消“语音反馈”。只记住播报偏好，不保存录音。</p>'
}
function fillSpeakers(){
  const box=$('#feedback-voice')
  if(!box)return
  const choices=feedbackPlayer.installed(),pref=readPref('speaker','')
  box.replaceChildren(new Option('内置普通话',''))
  for(const voice of choices){
    const short=/Huihui/i.test(voice.name)?'慧慧':/Yaoyao/i.test(voice.name)?'瑶瑶':/Kangkang/i.test(voice.name)?'康康':voice.name
    box.add(new Option('本机 · '+short,voice.voiceURI))
  }
  if(choices.some(v=>v.voiceURI===pref))box.value=pref
}
function paintFeedback(){
  if(!feedbackPlayer||!$('#feedback-preview'))return
  const reading=feedbackPlayer.playing
  const automatic=$('#voice-speak').checked
  const stopBtn=$('#feedback-stop'),againBtn=$('#feedback-replay')
  panel.classList.toggle('is-speaking',reading)
  const readyToReplay=!active||(!testing&&!whole&&!changing&&!!device?.replay)
  $('#feedback-preview').disabled=active||reading||changing
  againBtn.hidden=reading
  againBtn.disabled=!readyToReplay||!previousReply||changing
  stopBtn.hidden=!reading
  $('#feedback-rate').disabled=reading
  $('#feedback-voice').disabled=reading
  setText($('#feedback-status'),feedbackError||(reading?(active?'正在播报，收音已暂停。':'正在播报。')+nowSpeaking:automatic?'查班和操作后会自动播报。':'自动播报已关闭，仍可手动重播。'))
}
function stopFeedback(){feedbackPlayer?.halt()}
export function prepareFeedback(){
  if($('#voice-speak')?.checked)feedbackPlayer?.prime()
}
function resetReply(){
  previousReply=null;feedbackError=''
}
function startPlayback(reply){
  if(!reply||document.hidden||$('#modal').open)return Promise.resolve('stopped')
  if(active&&device?.stream?.getAudioTracks().some(t=>t.enabled))return Promise.resolve('stopped')
  feedbackError=''
  return feedbackPlayer.play(reply,$('#feedback-voice').value,Number($('#feedback-rate').value)||1)
}
function planned(kind,params={}){
  try{return composeFeedback(kind,{person:person?.snapshot?.(),audit:app?.getInfo?.().audit,...params})}
  catch{return composeFeedback('failed')}
}
function remember(reply){
  previousReply={reply,id:app.getInfo().id,version:app.getInfo().version}
  feedbackError=''
  paintFeedback()
}
function respond(kind,params={}){
  const reply=planned(kind,params)
  remember(reply)
  if(!$('#voice-speak').checked)return Promise.resolve('muted')
  return startPlayback(reply)
}
function repeatReply(){
  if(!previousReply||feedbackPlayer.playing)return
  const {reply,id,version}=previousReply
  if(id!==app.getInfo().id||version!==app.getInfo().version){resetReply();paintFeedback();return}
  if(active){device?.replay?.();return}
  return startPlayback(reply)
}
function replyTo(token,reason,result){
  if(result==='mismatch'||result==='failed'||result==='notReady')return respond(result)
  if(result==='blocked')return respond('failed',{error:outcome})
  if(token.startsWith('confirm-'))return respond(result==='success'?'success':'failed',{action:token.slice(8)})
  if(pending)return respond('pending',{action:pending.kind,manual:!repeat})
  if(token.startsWith('employee-'))return respond('employee')
  return respond(token,{reason})
}
export function manualReply(kind,action,employee){
  if(active||document.hidden||!app?.getInfo().ready)return
  const info=app.getInfo()
  if(info.routeName!=='staff'||(employee&&employee!==info.id))return
  return respond(kind,{action})
}
export function readAloud(){
  const reply=planned('lesson')
  remember(reply)
  return startPlayback(reply)
}
function setupFeedback(){
  feedbackPlayer=createFeedbackPlayer((reading,result,text)=>{
    nowSpeaking=reading?text:''
    feedbackError=result==='error'?'没有成功播放。请检查网页声音权限，或更换播报声音。':''
    if(feedbackError)notify(feedbackError,true)
    paintFeedback()
  })
  const enabled=$('#voice-speak'),rate=$('#feedback-rate')
  enabled.checked=readPref('feedbackOn','1')!=='0'
  const stored=readPref('feedbackRate','1')
  if(['0.88','1','1.12'].includes(stored))rate.value=stored
  fillSpeakers()
  window.speechSynthesis?.addEventListener?.('voiceschanged',fillSpeakers)
  enabled.onchange=()=>{
    savePref('feedbackOn',enabled.checked?'1':'0')
    if(!enabled.checked)stopFeedback()
    else if(!active&&!feedbackPlayer.playing)startPlayback(planned('enabled'))
    paintFeedback()
  }
  $('#feedback-voice').onchange=e=>{savePref('speaker',e.target.value);feedbackError='';paintFeedback()}
  rate.onchange=()=>savePref('feedbackRate',rate.value)
  $('#feedback-preview').onclick=()=>{if(!active)startPlayback(planned('preview'))}
  $('#feedback-replay').onclick=repeatReply
  $('#feedback-stop').onclick=()=>{
    const focused=document.activeElement===$('#feedback-stop')
    stopFeedback()
    if(focused)($('#feedback-replay').disabled?enabled:$('#feedback-replay')).focus({preventScroll:true})
  }
  window.addEventListener('pagehide',()=>{stopFeedback();feedbackPlayer.release()})
  paintFeedback()
}
