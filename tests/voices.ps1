# Local synthetic speech only. No speaker, microphone, service or file output.
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
[void][Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime]
$op=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Length -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1' } | Select-Object -First 1
function Await-WinOp($call, $type){
  $task=$op.MakeGenericMethod($type).Invoke($null,@($call))
  return $task.GetAwaiter().GetResult()
}
$words=@('查看今日班次','查看今天的班次','查看班次','今天有什么班','今天的排班','查一下今天的班次','我今天几点上班','今天有班吗','今天上什么班','查看本周班次','查看工时','开始培训','培训打卡','确认打卡','上岗','确认上岗','暂停','确认暂停','继续','确认继续','下岗','确认下岗','取消','停止语音','选择员工四号','不要上岗','不要确认下岗','不要查看今日班次','今天的天气怎么样','查看今日班次以后怎么办','确认下岗以后应该注意哪些事项','我没说确认上岗','我在喝咖啡','不要继续','我不想暂停','暂停计时','继续计时','查询今天的排班','今天我的班次','帮我看看今天的班次','今日班次','查看排班','放大文字','恢复字号','语音帮助','选择员工二十一号','确认下岗吗','我还没确认下岗','先别确认打卡','查看明天的班次','今天不上班','我今天不想上班')
$synth=[Windows.Media.SpeechSynthesis.SpeechSynthesizer]::new()
try {
  foreach($voice in [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices){
    if($voice.Language -ne 'zh-CN'){continue}
    $synth.Voice=$voice
    foreach($text in $words){
      $s=Await-WinOp ($synth.SynthesizeTextToStreamAsync($text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
      $reader=[Windows.Storage.Streams.DataReader]::new($s)
      try{
        $length=Await-WinOp ($reader.LoadAsync([uint32]$s.Size)) ([uint32])
        $bytes=New-Object byte[] $length
        $reader.ReadBytes($bytes)
        [Console]::WriteLine((@{voice=$voice.DisplayName;text=$text;wave=[Convert]::ToBase64String($bytes)}|ConvertTo-Json -Compress))
      }finally{$reader.Dispose();$s.Dispose()}
    }
  }
} finally { $synth.Dispose() }
