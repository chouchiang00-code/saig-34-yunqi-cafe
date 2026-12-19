param([switch]$Probe)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
# No OS microphone access. The browser supplies a single, explicitly authorised PCM clip over stdin.
function Test-WholePhrase([byte[]]$Pcm, $RecognizedAudio) {
  # SAPI may return a valid command prefix of a much longer sentence. Compare
  # its alignment to the active 20 ms windows across the entire utterance.
  if(-not $RecognizedAudio){return $false}
  $start=$RecognizedAudio.AudioPosition.TotalMilliseconds-80
  $end=$RecognizedAudio.AudioPosition.TotalMilliseconds+$RecognizedAudio.Duration.TotalMilliseconds+80
  $frames=[Math]::Floor($Pcm.Length/640)
  if($frames -lt 5){return $false}
  $power=[double[]]::new($frames)
  for($w=0;$w -lt $frames;$w++){
    [double]$sum=0
    $base=$w*640
    for($i=$base;$i -lt ($base+640);$i+=8){
      [double]$v=[BitConverter]::ToInt16($Pcm,$i)
      $sum+=$v*$v
    }
    $power[$w]=$sum/80
  }
  $sorted=$power.Clone()
  [Array]::Sort($sorted)
  $peak=$sorted[-1]
  $noise=$sorted[[int]($frames*0.15)]
  $threshold=[Math]::Max(10000.0,[Math]::Max($peak*0.007,[Math]::Min($noise*6.0,$peak*0.18)))
  $inside=0
  $outside=0
  for($w=0;$w -lt $frames;$w++){
    if($power[$w] -lt $threshold){continue}
    $at=$w*20+10
    if($at -lt $start -or $at -gt $end){$outside++}else{$inside++}
  }
  return ($inside -ge 4 -and $outside -lt 5 -and $outside -le [Math]::Max(2.0,$inside*0.14))
}
function New-CafeRecognitionContext {
  Add-Type -AssemblyName System.Speech
  $culture=[Globalization.CultureInfo]::GetCultureInfo('zh-CN')
  $engine=[System.Speech.Recognition.SpeechRecognitionEngine]::new($culture)
  $dict=Get-Content -Encoding UTF8 -Raw -LiteralPath (Join-Path $PSScriptRoot '..\data\phrases.json') | ConvertFrom-Json
  $words=[string[]]($dict.PSObject.Properties.Name)
  $builder=[System.Speech.Recognition.GrammarBuilder]::new()
  $builder.Culture=$culture
  $builder.Append([System.Speech.Recognition.Choices]::new($words))
  $commands=[System.Speech.Recognition.Grammar]::new($builder)
  $commands.Name='commands'
  $engine.LoadGrammar($commands)
  # Distinguish negative requests from positive requests, including confirmations.
  $negative=[System.Speech.Recognition.GrammarBuilder]::new()
  $negative.Culture=$culture
  $modifiers=[string[]]@('别','不','没','先别','别再','暂不','暂时别','先不','不用','不要','别着急','不要再','暂时不要','暂时不用','我不','我没','我没说','我还没','我不想','我不要','不需要','先不要','不可以','还不能','没有','不打算','不允许','拒绝','不必','请别','请不要')
  $actions=[string[]](@('打卡')+@($dict.PSObject.Properties | Where-Object { $_.Value -notin @('cancel','stop','ignore') } | ForEach-Object { $_.Name }))
  $negative.Append([System.Speech.Recognition.Choices]::new($modifiers))
  $negative.Append([System.Speech.Recognition.Choices]::new($actions))
  $block=[System.Speech.Recognition.Grammar]::new($negative)
  $block.Name='negation'
  $engine.LoadGrammar($block)
  # A constrained recognizer will otherwise try to fit out-of-range numbers
  # to an in-range ID, sometimes at high confidence. Supply non-actionable rivals.
  $numerals=@('','一','二','三','四','五','六','七','八','九')
  $outside=[Collections.Generic.List[string]]::new()
  foreach($n in @('零','负一','一百','两百','一千','几','多少','')) {
    $outside.Add('选择员工'+$n+'号')
  }
  for($i=21;$i -le 99;$i++){
    $n=$numerals[[Math]::Floor($i/10)]+'十'+$numerals[$i%10]
    $outside.Add('选择员工'+$n+'号')
  }
  $bounds=[System.Speech.Recognition.GrammarBuilder]::new()
  $bounds.Culture=$culture
  $bounds.Append([System.Speech.Recognition.Choices]::new($outside.ToArray()))
  $invalid=[System.Speech.Recognition.Grammar]::new($bounds)
  $invalid.Name='invalid-identifier'
  $engine.LoadGrammar($invalid)
  # Questions and wrong-day lookalikes must compete with the bare command.
  $rivals=[Collections.Generic.List[string]]::new()
  foreach($v in @('查看明天的班次','查看明日班次','查看昨天的班次','明天有什么班','今天不上班','我今天不上班','查看下周班次','查看今日班次以后怎么办')){$rivals.Add($v)}
  foreach($v in @('确认打卡','确认上岗','确认下岗','确认暂停','确认继续','培训打卡','上岗','暂停','继续','下岗')){
    foreach($suffix in @('吗','呢','了吗','可以吗','好不好','什么意思','以后怎么办')){$rivals.Add($v+$suffix)}
  }
  $q=[System.Speech.Recognition.GrammarBuilder]::new()
  $q.Culture=$culture
  $q.Append([System.Speech.Recognition.Choices]::new($rivals.ToArray()))
  $question=[System.Speech.Recognition.Grammar]::new($q)
  $question.Name='question'
  $engine.LoadGrammar($question)
  return @{engine=$engine;dict=$dict}
}
function Read-CafeClip($Context, [byte[]]$Bytes) {
  $engine=$Context.engine
  $dict=$Context.dict
  $signal=$null
  try {
    if($bytes.Length -lt 3200 -or $bytes.Length -gt 224000 -or ($bytes.Length % 2) -ne 0){ throw 'Invalid duration' }
    $signal=[IO.MemoryStream]::new()
    $signal.Write($bytes,0,$bytes.Length)
    $signal.Write([byte[]]::new(19200),0,19200)
    $signal.Position=0
    $fmt=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
    $engine.SetInputToAudioStream($signal,$fmt)
    $result=$engine.Recognize([TimeSpan]::FromSeconds(7))
    $confidence=0
    $token='ignore'
    $reason='unclear'
    $candidate=''
    if($result) {
      if($result.Grammar.Name -eq 'negation'){$reason='negative'}
      if($result.Grammar.Name -eq 'invalid-identifier'){$reason='employee'}
      if($result.Grammar.Name -eq 'question'){$reason='question'}
      $confidence=[Math]::Round([double]$result.Confidence,4)
      $phrase=$result.Text -replace '\s',''
      $found=$dict.PSObject.Properties[$phrase]
      if($found -and $result.Grammar.Name -eq 'commands'){
        $minimum=if($found.Value -like 'confirm-*' -or $found.Value -like 'employee-*'){0.89}else{0.74}
        $candidate=$found.Value
        if($found.Value -eq 'ignore'){$reason='unmatched'}
        elseif($confidence -lt $minimum){$reason='uncertain'}
        elseif(-not (Test-WholePhrase $bytes $result.Audio)){$reason='partial'}
        else{$token=$found.Value;$reason='matched'}
      }
    }
    return @{token=$token;confidence=$confidence;candidate=$candidate;reason=$reason}
  } finally {
    $engine.SetInputToNull()
    if($signal){$signal.Dispose()}
    if($bytes){[Array]::Clear($bytes,0,$bytes.Length)}
  }
}
# Dot sourcing exports only the same grammar and recognizer for offline fixture checks.
if($MyInvocation.InvocationName -eq '.') { return }
$ctx=$null
try {
  $ctx=New-CafeRecognitionContext
  if($Probe) {
    $output=@{available=$true;engine=$ctx.engine.RecognizerInfo.Id}
  } else {
    $output=Read-CafeClip $ctx ([Convert]::FromBase64String([Console]::In.ReadToEnd()))
  }
  [Console]::WriteLine(($output|ConvertTo-Json -Compress))
} catch {
  [Console]::WriteLine('{"available":false,"token":"ignore"}')
} finally {
  if($ctx){$ctx.engine.Dispose()}
}
