param([string]$Liste,[string]$Ordner,[string]$Stimme="Microsoft Katja",[double]$Tempo=1.0)
# Liste: UTF-8-JSON [{ "datei":"1.wav", "text":"..." }] -> WAV je Eintrag (Windows-Stimme, ohne Internet)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime] | Out-Null
$asTask=([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq "IAsyncOperation``1" })[0]
function Warte($op,$typ){ $t=$asTask.MakeGenericMethod($typ).Invoke($null,@($op)); $t.Wait(-1) | Out-Null; $t.Result }
$s=New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$s.Voice=[Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | ? DisplayName -eq $Stimme
$s.Options.SpeakingRate=$Tempo; $s.Options.AppendedSilence=1; $s.Options.PunctuationSilence=1
foreach($e in (Get-Content $Liste -Raw -Encoding UTF8 | ConvertFrom-Json)){
  $st=Warte ($s.SynthesizeTextToStreamAsync($e.text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $r=New-Object Windows.Storage.Streams.DataReader($st.GetInputStreamAt(0)); Warte ($r.LoadAsync([uint32]$st.Size)) ([uint32]) | Out-Null
  $b=New-Object byte[] ([int]$st.Size); $r.ReadBytes($b); [IO.File]::WriteAllBytes((Join-Path $Ordner $e.datei),$b)
}