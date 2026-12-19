# Reuse the local Windows recognizer across a short burst of requests.
# No device access, disk output or network. Every line represents one bounded clip.
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'speech.ps1')
$context=$null
try {
  $context=New-CafeRecognitionContext
  while($null -ne ($line=[Console]::In.ReadLine())){
    if($line.Length -eq 0){break}
    try {
      if($line.Length -gt 298668){throw 'Invalid clip length'}
      $samples=[Convert]::FromBase64String($line)
      $line=$null
      $response=Read-CafeClip $context $samples
      [Console]::WriteLine(($response|ConvertTo-Json -Compress))
      [Console]::Out.Flush()
    } finally {
      if($samples){[Array]::Clear($samples,0,$samples.Length)}
      $samples=$null
      $line=$null
    }
  }
} catch {
  [Console]::WriteLine('{"available":false,"token":"ignore"}')
  [Console]::Out.Flush()
} finally {
  if($context){$context.engine.Dispose()}
}
