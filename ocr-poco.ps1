param(
  [Parameter(Mandatory=$true)][string]$Caminho,
  [switch]$Capturar,
  [switch]$SoCapturar,
  [int]$X = -1,
  [int]$Y = -1,
  [int]$W = -1,
  [int]$H = -1,
  [int]$Escala = 1,
  [switch]$Limiar
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$OutputEncoding = [Console]::OutputEncoding
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics,ContentType=WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime] | Out-Null
[Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime] | Out-Null

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}

if ($Capturar -or $SoCapturar) {
  $ponto = [System.Windows.Forms.Cursor]::Position
  $tela = [System.Windows.Forms.Screen]::FromPoint($ponto)
  $limites = $tela.Bounds
  $bmpTela = New-Object System.Drawing.Bitmap $limites.Width, $limites.Height
  $gTela = [System.Drawing.Graphics]::FromImage($bmpTela)
  $gTela.CopyFromScreen($limites.Location, [System.Drawing.Point]::Empty, $limites.Size)
  $bmpTela.Save($Caminho, [System.Drawing.Imaging.ImageFormat]::Png)
  $gTela.Dispose()
  $bmpTela.Dispose()
}
if ($SoCapturar) { return }

function Limiar-Bitmap($bmp, $corte) {
  $w = $bmp.Width
  $h = $bmp.Height
  $fmt = [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
  $src = $bmp
  $copia = $null
  if ($bmp.PixelFormat -ne $fmt) {
    $copia = New-Object System.Drawing.Bitmap $w, $h, $fmt
    $gCopia = [System.Drawing.Graphics]::FromImage($copia)
    $gCopia.DrawImage($bmp, 0, 0, $w, $h)
    $gCopia.Dispose()
    $src = $copia
  }
  $saida = New-Object System.Drawing.Bitmap $w, $h, $fmt
  $rect = New-Object System.Drawing.Rectangle 0, 0, $w, $h
  $dadosSrc = $src.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, $fmt)
  $dadosDst = $saida.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::WriteOnly, $fmt)
  $bytes = [Math]::Abs($dadosSrc.Stride) * $h
  $bufSrc = New-Object byte[] $bytes
  $bufDst = New-Object byte[] $bytes
  [System.Runtime.InteropServices.Marshal]::Copy($dadosSrc.Scan0, $bufSrc, 0, $bytes)
  for ($i = 0; $i -lt $bytes; $i += 4) {
    $lum = [int](0.11 * $bufSrc[$i] + 0.59 * $bufSrc[$i + 1] + 0.3 * $bufSrc[$i + 2])
    if ($lum -ge $corte) {
      $bufDst[$i] = 255; $bufDst[$i + 1] = 255; $bufDst[$i + 2] = 255; $bufDst[$i + 3] = 255
    } else {
      $bufDst[$i] = 0; $bufDst[$i + 1] = 0; $bufDst[$i + 2] = 0; $bufDst[$i + 3] = 255
    }
  }
  [System.Runtime.InteropServices.Marshal]::Copy($bufDst, 0, $dadosDst.Scan0, $bytes)
  $src.UnlockBits($dadosSrc)
  $saida.UnlockBits($dadosDst)
  if ($copia) { $copia.Dispose() }
  return $saida
}

$origem = [System.Drawing.Bitmap]::FromFile($Caminho)
$trabalho = $origem
$recortado = $null
$limpo = $null
$ampliado = $null
try {
  if ($W -gt 0 -and $H -gt 0) {
    $x0 = [Math]::Max(0, $X)
    $y0 = [Math]::Max(0, $Y)
    $w0 = [Math]::Min($W, $origem.Width - $x0)
    $h0 = [Math]::Min($H, $origem.Height - $y0)
    if ($w0 -gt 8 -and $h0 -gt 8) {
      $recortado = $origem.Clone((New-Object System.Drawing.Rectangle $x0, $y0, $w0, $h0), $origem.PixelFormat)
      $trabalho = $recortado
    }
  }
  if ($Limiar) {
    $limpo = Limiar-Bitmap $trabalho 90
    $trabalho = $limpo
  }
  if ($Escala -gt 1) {
    $ampliado = New-Object System.Drawing.Bitmap ($trabalho.Width * $Escala), ($trabalho.Height * $Escala)
    $gAmp = [System.Drawing.Graphics]::FromImage($ampliado)
    $gAmp.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $gAmp.DrawImage($trabalho, 0, 0, $ampliado.Width, $ampliado.Height)
    $gAmp.Dispose()
    $trabalho = $ampliado
  }
  $ocrPath = $Caminho
  if ($trabalho -ne $origem) {
    $ocrPath = $Caminho + '-ocr.png'
    $trabalho.Save($ocrPath, [System.Drawing.Imaging.ImageFormat]::Png)
  }
} finally {
  if ($ampliado) { $ampliado.Dispose() }
  if ($limpo) { $limpo.Dispose() }
  if ($recortado) { $recortado.Dispose() }
  $origem.Dispose()
}

$arquivo = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($ocrPath)) ([Windows.Storage.StorageFile])
$fluxo = Await ($arquivo.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($fluxo)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$fluxo.Dispose()
$idioma = New-Object Windows.Globalization.Language 'pt-BR'
$motor = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($idioma)
if (-not $motor) { $motor = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
if (-not $motor) { throw 'OCR indisponivel' }
$resultado = Await ($motor.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
$linhas = @()
foreach ($linha in $resultado.Lines) {
  $texto = ($linha.Words | ForEach-Object { $_.Text }) -join ' '
  if (-not $texto) { continue }
  $x1 = [double]::PositiveInfinity; $y1 = [double]::PositiveInfinity; $x2 = 0; $y2 = 0
  foreach ($palavra in $linha.Words) {
    $r = $palavra.BoundingRect
    if ($r.X -lt $x1) { $x1 = $r.X }
    if ($r.Y -lt $y1) { $y1 = $r.Y }
    if (($r.X + $r.Width) -gt $x2) { $x2 = $r.X + $r.Width }
    if (($r.Y + $r.Height) -gt $y2) { $y2 = $r.Y + $r.Height }
  }
  $linhas += [pscustomobject]@{ texto = $texto; x = [int]$x1; y = [int]$y1; w = [int]($x2 - $x1); h = [int]($y2 - $y1) }
}
if ($ocrPath -ne $Caminho -and (Test-Path $ocrPath)) { Remove-Item $ocrPath -Force }
Write-Output ("META`t" + $bitmap.PixelWidth + "`t" + $bitmap.PixelHeight)
foreach ($linha in $linhas) {
  $texto = ([string]$linha.texto) -replace "[\t\r\n]", " "
  Write-Output ("LINHA`t" + $linha.x + "`t" + $linha.y + "`t" + $linha.w + "`t" + $linha.h + "`t" + $texto)
}
