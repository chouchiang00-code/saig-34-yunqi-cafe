param(
  [string]$OutputDirectory,
  [ValidateSet('all','quick','negative','stress','http','guards')][string]$Suite='all'
)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$project=Split-Path -Parent $PSScriptRoot
. (Join-Path $project 'tools\speech.ps1')
# Local synthesizer output always goes to a MemoryStream, never a microphone or speaker.
$ctx=New-CafeRecognitionContext
$speaker=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$speaker.SelectVoice('Microsoft Huihui Desktop')
$format=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
$matrix=[Collections.Generic.List[object]]::new()
function Get-LocalDictionaryDigest([string]$Name) {
  $algo=[Security.Cryptography.SHA256]::Create()
  try {
    return [BitConverter]::ToString($algo.ComputeHash([IO.File]::ReadAllBytes((Join-Path $project $Name)))).Replace('-','')
  } finally {$algo.Dispose()}
}
function Add-VoiceCheck([string]$Group,[string]$Phrase,[string[]]$Expected,[int]$Rate=0) {
  $matrix.Add([PSCustomObject]@{group=$Group;phrase=$Phrase;expected=$Expected;rate=$Rate})
}
$navigation=[ordered]@{
  '排班管理'='schedule';'查看排班'='schedule';'我的工作台'='staff';'返回工作台'='staff'
  '工时结算'='ledger';'打开结算'='ledger';'放大文字'='large';'开启大字'='large'
  '恢复字号'='normal';'关闭大字'='normal';'查看缺口'='gaps';'检查冲突'='audit'
  '全员校验'='audit';'语音帮助'='help'
}
$base=[ordered]@{
  '今日班次'='today';'今天的班次'='today';'今天的排班'='today';'今天有班吗'='today';'今天上什么班'='today';'查一下今天的班次'='today';'我今天几点上班'='today';'帮我看看今天的班次'='today';'查询今天的排班'='today';'今天我的班次'='today'
  '查看今日班次'='today';'查看今天的班次'='today';'今天有什么班'='today';'查看班次'='today'
  '查看本周班次'='week';'查看工时'='time';'查看计时'='time';'查看结算'='time'
  '上岗'='start';'开始上岗'='start';'暂停'='pause';'暂停计时'='pause'
  '继续'='resume';'继续计时'='resume';'下岗'='finish';'结束工作'='finish'
  '开始培训'='lesson';'培训打卡'='train';'确认上岗'='confirm-start';'确认暂停'='confirm-pause'
  '确认继续'='confirm-resume';'确认下岗'='confirm-finish';'确认打卡'='confirm-train'
  '取消'='cancel';'取消下岗'='cancel';'取消操作'='cancel';'不确认'='cancel'
  '停止语音'='stop';'关闭语音'='stop'
}
$nums='一 二 三 四 五 六 七 八 九 十 十一 十二 十三 十四 十五 十六 十七 十八 十九 二十'.Split(' ')
$reject=@(
 '不要上岗','不想上岗','不要下岗','不下岗','不要暂停','不要继续','不要打卡','禁止','你好','我没说话','我不同意','上下岗',
 '先别下岗','还不能确认继续','先不查看本周班次','暂时不要确认暂停','不确认暂停','别确认上岗',
 '别放大文字','暂时不要开启大字','我不想恢复字号','先别返回工作台','不要打开结算','不需要检查冲突','请别排班管理',
 '不要选择员工一号','先不要选择员工十一号','我不想选择员工二十号','选择员工零号','选择员工二十一号','选择员工三十号',
 '确认下岗以后应该注意哪些事项','暂停计时以后会保留我的工时吗','工时结算这个词怎么解释','查看缺口之后可以修改吗',
 '选择员工八号的上岗时间能不能往后调一点','今天天气真好','这个月的工作时间有点长','排班到底是谁来管','你能给我讲个故事吗'
)
$rates=if($Suite -eq 'stress'){@(-2,2)}else{@(0)}
foreach($rate in $rates){
  if($Suite -eq 'guards'){
    $digits='零 一 二 三 四 五 六 七 八 九'.Split(' ')
    foreach($number in @(0)+(21..99)) {
      $text=if($number -eq 0){'零'}else{$digits[[int][Math]::Floor($number/10)]+'十'+$(if(($number%10) -gt 0){$digits[$number%10]}else{''})}
      Add-VoiceCheck 'invalid-id' ('选择员工'+$text+'号') @('ignore','cancel','stop')
    }
    foreach($command in $navigation.Keys){Add-VoiceCheck 'negative-navigation' ('暂时不要'+$command) @('ignore','cancel','stop')}
    foreach($num in $nums){Add-VoiceCheck 'negative-employee' ('请别选择员工'+$num+'号') @('ignore','cancel','stop')}
    foreach($command in $base.Keys){
      if($base[$command] -notin @('cancel','stop')){Add-VoiceCheck 'negative-existing' ('我不想'+$command) @('ignore','cancel','stop')}
    }
    continue
  }
  if($Suite -ne 'negative'){
    foreach($k in $navigation.Keys){Add-VoiceCheck 'navigation' $k $navigation[$k] $rate}
    for($i=0;$i -lt 20;$i++){Add-VoiceCheck 'employee' ('选择员工'+$nums[$i]+'号') ('employee-E'+($i+1).ToString('D2')) $rate}
    if($Suite -ne 'quick'){foreach($k in $base.Keys){Add-VoiceCheck 'existing' $k $base[$k] $rate}}
  }
  if($Suite -ne 'quick'){
    foreach($k in $reject){ Add-VoiceCheck 'negative' $k @('ignore','cancel','stop') $rate }
  }
}
$steps=[Collections.Generic.List[object]]::new()
$errors=0
$begin=[DateTime]::UtcNow
try {
 foreach($test in $matrix) {
  $speaker.Rate=$test.rate
  $audio=[IO.MemoryStream]::new()
  try{
    $speaker.SetOutputToAudioStream($audio,$format)
    $speaker.Speak($test.phrase)
    $speaker.SetOutputToNull()
    $signal=$audio.ToArray()
  } finally { $audio.Dispose() }
  $timer=[Diagnostics.Stopwatch]::StartNew()
  if($Suite -eq 'http'){
    $r=Invoke-RestMethod -Uri 'http://127.0.0.1:8334/api/speech' -Method Post -Headers @{Origin='http://127.0.0.1:8334'} -ContentType 'application/octet-stream' -Body $signal -TimeoutSec 16
  } else {
    $r=Read-CafeClip $ctx $signal
  }
  $timer.Stop()
  $ok=($test.expected -contains $r.token)
  if(-not $ok){$errors++;[Console]::WriteLine(('Mismatch: '+$test.phrase+' at rate '+$test.rate+' => '+$r.token+' ('+$r.confidence+') expected '+($test.expected -join '/')))}
  $steps.Add([PSCustomObject]@{group=$test.group;phrase=$test.phrase;rate=$test.rate;expected=$test.expected;actual=$r.token;confidence=$r.confidence;milliseconds=$timer.ElapsedMilliseconds;status=$(if($ok){'通过'}else{'未达标'})})
 }
 $summary=[ordered]@{}
 foreach($g in ($steps | Group-Object group)){
   $fail=@($g.Group | Where-Object {$_.status -eq '未达标'}).Count
   $summary[$g.Name]=[ordered]@{total=$g.Count;matched=($g.Count-$fail);failed=$fail}
 }
 $report=[ordered]@{
   started=$begin.ToString('o');completed=[DateTime]::UtcNow.ToString('o');suite=$Suite
   scope='本机合成音频，16 kHz 单声道 16 位 PCM。无真人发声、无麦克风或扬声器，非真人语音或读屏证据。'
   method=$(if($Suite -eq 'http'){'独立本机 8334 接口逐条识别。'}else{'复用生产词表、同一引擎和整句校验函数逐条识别。'})
   speechSha256=(Get-LocalDictionaryDigest 'tools\speech.ps1')
   dictionarySha256=(Get-LocalDictionaryDigest 'data\phrases.json')
   engine=$ctx.engine.RecognizerInfo.Id;synthesizer=$speaker.Voice.Name;total=$steps.Count;failed=$errors
   summary=$summary;steps=$steps;status=$(if($errors){'未达标'}else{'通过'})
 }
 [Console]::WriteLine(($summary|ConvertTo-Json -Depth 4 -Compress))
 if($OutputDirectory){
   [IO.Directory]::CreateDirectory($OutputDirectory) | Out-Null
   [IO.File]::WriteAllText((Join-Path $OutputDirectory ('voice-dictionary-'+$Suite+'.json')),($report|ConvertTo-Json -Depth 6),[Text.UTF8Encoding]::new($false))
 }
}finally{
 $speaker.Dispose()
 $ctx.engine.Dispose()
}
if($errors){exit 1}
