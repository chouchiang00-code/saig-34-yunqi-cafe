# Synthetic PCM for offline integration tests. No microphone is used.
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$synth=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$synth.SelectVoice('Microsoft Huihui Desktop')
$fmt=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
$words=@('查看今日班次','查看工时','上岗','暂停','继续','下岗','确认上岗','确认暂停','确认继续','确认下岗','取消','开始培训','培训打卡','确认打卡','停止语音','今天天气真好','不要上岗','不要下岗')
$words+=@('先别下岗','暂时不要确认暂停','确认下岗以后应该注意哪些事项','暂停计时以后会保留我的工时吗')
$words+=@('继续计时','暂停计时','打开结算','查看排班','我的工作台','工时结算','查看缺口','全员校验','放大文字','恢复字号','选择员工四号','选择员工一号','选择员工二十号','语音帮助','查看本周班次')
$output=@{}
try{
  foreach($word in $words){
    $audio=[IO.MemoryStream]::new()
    $synth.SetOutputToAudioStream($audio,$fmt)
    $synth.Speak($word)
    $synth.SetOutputToNull()
    $output[$word]=[Convert]::ToBase64String($audio.ToArray())
    $audio.Dispose()
  }
  [Console]::WriteLine(($output|ConvertTo-Json -Compress))
} finally { $synth.Dispose() }

