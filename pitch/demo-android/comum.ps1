# comum.ps1: funções usadas pelos scripts da demo (scrcpy + adb).
# Carregado pelos outros scripts com ". (Join-Path $PSScriptRoot 'comum.ps1')".
# Feito para o PowerShell 5.1 que já vem no Windows.

$ErrorActionPreference = 'Stop'

# Versão e SHA-256 publicados em https://github.com/Genymobile/scrcpy/blob/master/doc/windows.md
$script:ScrcpyVersao = '5.1'
$script:ScrcpyZips = @{
    'AMD64' = @{ Nome = 'scrcpy-win64-v5.1';    Sha256 = 'c605b06a5875f54dcceecc499dcee0eca0e3102ecfacf738660c12dbcbdc78d4' }
    'x86'   = @{ Nome = 'scrcpy-win32-v5.1';    Sha256 = 'cc2a110e7caa93f32aa2c9a0cc2d5e8158fabfb07e30e38a276f04839986b641' }
    'ARM64' = @{ Nome = 'scrcpy-winarm64-v5.1'; Sha256 = 'd8ef91552640f896fd79a8d09e0ed7b8dac7fc43263e26e4203b680c7a287ddc' }
}
$script:PastaZip = Join-Path $env:LOCALAPPDATA 'Programs\scrcpy'
$script:LogEspelho = Join-Path $env:TEMP 'sos-pelotas-espelho.log'

# ---------- programas ----------

# Roda um programa de linha de comando e devolve a saída (stdout e stderr) e o código de saída.
# No PowerShell 5.1, stderr de programa externo com ErrorActionPreference=Stop vira erro fatal
# (o adb escreve "* daemon not running" no stderr), por isso a preferência muda só aqui dentro.
function Invoke-Nativo([string]$Exe, [string[]]$Argumentos) {
    $eap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $saida = & $Exe @Argumentos 2>&1 | ForEach-Object { "$_" }
        $codigo = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $eap
    }
    return [pscustomobject]@{ Saida = @($saida); Codigo = $codigo }
}

# Caminho do scrcpy: primeiro o instalado por este kit, depois o do WinGet, depois o PATH.
function Find-Scrcpy {
    $candidatos = @()
    if (Test-Path $script:PastaZip) {
        $candidatos += Get-ChildItem -Path $script:PastaZip -Filter 'scrcpy.exe' -Recurse -ErrorAction SilentlyContinue |
            Select-Object -ExpandProperty FullName
    }
    $winget = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
    if (Test-Path $winget) {
        $candidatos += Get-ChildItem -Path $winget -Directory -Filter 'Genymobile.scrcpy*' -ErrorAction SilentlyContinue |
            ForEach-Object { Get-ChildItem -Path $_.FullName -Filter 'scrcpy.exe' -Recurse -ErrorAction SilentlyContinue } |
            Select-Object -ExpandProperty FullName
    }
    $cmd = Get-Command 'scrcpy' -ErrorAction SilentlyContinue
    if ($cmd) { $candidatos += $cmd.Source }
    foreach ($c in $candidatos) {
        if ($c -and (Test-Path $c)) { return $c }
    }
    return $null
}

# O adb que vem junto do scrcpy (mesma versão evita o "adb server version doesn't match").
function Find-Adb([string]$Scrcpy) {
    if ($Scrcpy) {
        foreach ($nome in @('adb.exe', 'adb')) {
            $vizinho = Join-Path (Split-Path $Scrcpy) $nome
            if (Test-Path $vizinho) { return $vizinho }
        }
    }
    $cmd = Get-Command 'adb' -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

# ---------- celular ----------

# Lista do "adb devices": [{Serial, Estado}], com Estado = device, unauthorized, offline...
function Get-Celulares([string]$Adb) {
    $r = Invoke-Nativo $Adb @('devices')
    $lista = @()
    foreach ($linha in $r.Saida) {
        if ($linha -match '^\s*$' -or $linha -match '^List of devices' -or $linha -match '^\s*\*') { continue }
        $partes = $linha.Trim() -split '\s+', 2
        if ($partes.Count -lt 2) { continue }
        $lista += [pscustomobject]@{ Serial = $partes[0]; Estado = $partes[1].Trim() }
    }
    return ,$lista
}

$script:MsgNenhum = @'
Nenhum celular encontrado.
- Ligue o cabo USB e desbloqueie o celular.
- Confira se a "Depuração USB" está ativa (Opções do desenvolvedor).
- Se o celular perguntar "Permitir depuração USB?", toque em Permitir.
- Alguns cabos só carregam: teste outro cabo.
'@

# Confere o celular conectado e devolve o número de série dele. Mensagens em português para cada caso.
function Resolve-Celular([string]$Adb, [string]$Serial) {
    $todos = Get-Celulares $Adb
    if ($Serial) {
        $escolhido = @($todos | Where-Object { $_.Serial -eq $Serial })
        if ($escolhido.Count -eq 0) {
            $outros = ($todos | ForEach-Object { $_.Serial }) -join ', '
            if (-not $outros) { $outros = 'nenhum' }
            throw "O celular $Serial não está conectado. Conectados agora: $outros."
        }
        $todos = $escolhido
    }
    if ($todos.Count -eq 0) { throw $script:MsgNenhum }
    $prontos = @($todos | Where-Object { $_.Estado -eq 'device' })
    if ($prontos.Count -eq 0) {
        $estado = $todos[0].Estado
        if ($estado -eq 'unauthorized') {
            throw 'O celular ainda não autorizou este computador. Desbloqueie a tela e toque em "Permitir" (marque "Sempre permitir neste computador").'
        }
        if ($estado -eq 'offline') {
            throw 'O celular aparece como desconectado (offline). Tire o cabo e ligue de novo.'
        }
        throw "O celular está no estado '$estado'. Tire o cabo, ligue de novo e desbloqueie a tela."
    }
    if ($prontos.Count -gt 1) {
        $series = ($prontos | ForEach-Object { $_.Serial }) -join ', '
        throw "Há mais de um celular conectado ($series). Deixe só o da demo ou use -Serial <número>."
    }
    return $prontos[0].Serial
}

# Tamanho da tela do celular em retrato (usa o "Override size" se houver).
function Get-TelaCelular([string]$Adb, [string]$Serial) {
    $r = Invoke-Nativo $Adb @('-s', $Serial, 'shell', 'wm', 'size')
    $fisico = $null
    $override = $null
    foreach ($l in $r.Saida) {
        if ($l -match 'Physical size:\s*(\d+)x(\d+)') { $fisico = @([int]$Matches[1], [int]$Matches[2]) }
        if ($l -match 'Override size:\s*(\d+)x(\d+)') { $override = @([int]$Matches[1], [int]$Matches[2]) }
    }
    $t = if ($override) { $override } else { $fisico }
    if (-not $t) { return $null }
    return [pscustomobject]@{
        Largura = [math]::Min($t[0], $t[1])
        Altura  = [math]::Max($t[0], $t[1])
    }
}

# ---------- tela do notebook ----------

# Tela do celular no slide da demo (o slide com a moldura de celular), em px do slide de
# 1920 x 1080. Os mesmos números estão em pitch/build_deck.py (QUADRO). Ao mudar aqui, mude lá.
$script:QuadroSlide = @{ X = 745; Y = 75; Largura = 430; Altura = 930 }

# Monitor principal, em pixels reais. Com o projetor em "Duplicar" (Win+P), é o que aparece no telão.
# O scrcpy posiciona a janela em pixels reais. Com a escala do Windows em 125% ou 150%, a medida
# comum da tela vem reduzida (1920 x 1080 vira 1536 x 864), então a medida real é pedida ao Windows.
function Get-Monitor {
    try {
        Add-Type -Namespace SosPelotas -Name Tela -MemberDefinition @'
[DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr hWnd);
[DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);
[DllImport("gdi32.dll")] public static extern int GetDeviceCaps(IntPtr hdc, int nIndex);
'@
        $dc = [SosPelotas.Tela]::GetDC([IntPtr]::Zero)
        try {
            $w = [SosPelotas.Tela]::GetDeviceCaps($dc, 118)   # DESKTOPHORZRES: largura real
            $h = [SosPelotas.Tela]::GetDeviceCaps($dc, 117)   # DESKTOPVERTRES: altura real
        } finally {
            [void][SosPelotas.Tela]::ReleaseDC([IntPtr]::Zero, $dc)
        }
        if ($w -gt 0 -and $h -gt 0) {
            return [pscustomobject]@{ X = 0; Y = 0; Largura = $w; Altura = $h }
        }
    } catch { }
    try {
        Add-Type -AssemblyName System.Windows.Forms
        $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
        return [pscustomobject]@{ X = $b.X; Y = $b.Y; Largura = $b.Width; Altura = $b.Height }
    } catch {
        return [pscustomobject]@{ X = 0; Y = 0; Largura = 1920; Altura = 1080 }
    }
}

# Posição e tamanho da janela do espelho, em pixels da tela.
# Padrão: dentro da moldura de celular do slide. O slide em tela cheia é ajustado à tela (com
# faixas se ela não for 16:9) e o celular inteiro cabe no quadro, sem distorcer.
#   TamanhoPct           tamanho em relação ao quadro (100 = encaixa)
#   DeslocaX, DeslocaY   ajuste fino em pixels (positivo = para a direita e para baixo)
#   NaDireita            sem a moldura: no lado direito da tela, com AlturaPct e MargemPct
#   X, Y, Largura, Altura em pixels têm prioridade sobre o cálculo.
function Get-Geometria($Monitor, $Tela, [int]$TamanhoPct = 100, [int]$DeslocaX = 0, [int]$DeslocaY = 0,
                       [switch]$NaDireita, [int]$AlturaPct = 80, [int]$MargemPct = 6,
                       [int]$X = -1, [int]$Y = -1, [int]$Largura = 0, [int]$Altura = 0) {
    if ($Tela) { $prop = $Tela.Largura / $Tela.Altura } else { $prop = 9 / 19.5 }
    if ($NaDireita) {
        $h = $Monitor.Altura * $AlturaPct / 100
        $w = $h * $prop
        $cx = $Monitor.X + $Monitor.Largura - $Monitor.Largura * $MargemPct / 100 - $w / 2
        $cy = $Monitor.Y + $Monitor.Altura / 2
    } else {
        $escala = [math]::Min($Monitor.Largura / 1920, $Monitor.Altura / 1080)
        $q = $script:QuadroSlide
        $qw = $q.Largura * $escala * $TamanhoPct / 100
        $qh = $q.Altura * $escala * $TamanhoPct / 100
        $h = [math]::Min($qh, $qw / $prop)
        $w = $h * $prop
        $cx = $Monitor.X + ($Monitor.Largura - 1920 * $escala) / 2 + ($q.X + $q.Largura / 2) * $escala + $DeslocaX
        $cy = $Monitor.Y + ($Monitor.Altura - 1080 * $escala) / 2 + ($q.Y + $q.Altura / 2) * $escala + $DeslocaY
    }
    if ($Altura -gt 0) { $h = $Altura; $w = $h * $prop }
    if ($Largura -gt 0) { $w = $Largura }
    $px = $cx - $w / 2
    $py = $cy - $h / 2
    if ($X -ge 0) { $px = $X }
    if ($Y -ge 0) { $py = $Y }
    return [pscustomobject]@{
        X = [int][math]::Round($px); Y = [int][math]::Round($py)
        Largura = [int][math]::Round($w); Altura = [int][math]::Round($h)
    }
}

# No console, escreve. Com -Janela (atalho de teclado, sem console), abre uma caixa por cima de tudo.
function Show-Mensagem([string]$Texto, [switch]$Erro, [switch]$Janela) {
    if ($Janela) {
        try {
            Add-Type -AssemblyName System.Windows.Forms
            $icone = if ($Erro) { 'Error' } else { 'Information' }
            [void][System.Windows.Forms.MessageBox]::Show($Texto, 'Espelho do celular', 'OK', $icone, 'Button1', 'DefaultDesktopOnly')
            return
        } catch { }
    }
    if ($Erro) { Write-Host $Texto -ForegroundColor Red } else { Write-Host $Texto }
}
