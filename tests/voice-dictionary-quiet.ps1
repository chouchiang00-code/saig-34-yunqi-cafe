param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
. (Join-Path $PSScriptRoot '..\tools\speech.ps1')
$inputs=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $OutputDirectory 'voice-dictionary-all.json') | ConvertFrom-Json
$ctx=New-CafeRecognitionContext
$speaker=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$speaker.SelectVoice('Microsoft Huihui Desktop')
$format=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
$checks=[Collections.Generic.List[object]]::new()
$failed=0
try{
  foreach($t in $inputs.steps){
    $audio=[IO.MemoryStream]::new()
    try {
      $speaker.SetOutputToAudioStream($audio,$format)
      $speaker.Speak($t.phrase)
      $speaker.SetOutputToNull()
      $pcm=$audio.ToArray()
    } finally {$audio.Dispose()}
    $values=[int16[]]::new($pcm.Length/2)
    [Buffer]::BlockCopy($pcm,0,$values,0,$pcm.Length)
    for($i=0;$i -lt $values.Length;$i++){$values[$i]=[Int16]($values[$i]*0.25)}
    $envelope=[byte[]]::new($pcm.Length+12800)
    [Buffer]::BlockCopy($values,0,$envelope,9600,$pcm.Length)
    $heard=Read-CafeClip $ctx $envelope
    $ok=($t.expected -contains $heard.token)
    if(-not $ok){$failed++;[Console]::WriteLine($t.phrase+' => '+$heard.token)}
    $checks.Add([PSCustomObject]@{group=$t.group;phrase=$t.phrase;expected=$t.expected;actual=$heard.token;confidence=$heard.confidence;status=$(if($ok){'通过'}else{'未达标'})})
  }
  $result=[ordered]@{
    time=[DateTime]::UtcNow.ToString('o');method='Huihui 本机合成，音频样本幅值乘 0.25，前置 300 毫秒、后置 100 毫秒静音。无实体麦克风与音响。'
    engine=$ctx.engine.RecognizerInfo.Id
    total=$checks.Count;failed=$failed;steps=$checks;status=$(if($failed){'未达标'}else{'通过'})
  }
  [IO.File]::WriteAllText((Join-Path $OutputDirectory 'voice-dictionary-quiet.json'),($result | ConvertTo-Json -Depth 5),[Text.UTF8Encoding]::new($false))
  [Console]::WriteLine('Quiet synthetic clips: '+$checks.Count+', mismatches: '+$failed)
}finally{
  $ctx.engine.Dispose()
  $speaker.Dispose()
}
if($failed){exit 1}
