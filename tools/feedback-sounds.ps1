# Regenerate the offline phrase lexicon from application vocabulary.
# No microphone, loudspeaker, network, employee records, or recognition fixtures.
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$voice=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$format=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
try{
 $voice.SelectVoice('Microsoft Huihui Desktop')
 $voice.Rate=1
 $words=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd()))|ConvertFrom-Json
 foreach($word in $words.PSObject.Properties){
   $buf=[IO.MemoryStream]::new()
   try{
     $voice.SetOutputToAudioStream($buf,$format)
     $voice.Speak([string]$word.Value)
     $voice.SetOutputToNull()
     [Console]::WriteLine($word.Name+' '+[Convert]::ToBase64String($buf.ToArray()))
   }finally{$buf.Dispose()}
 }
}finally{$voice.Dispose()}
