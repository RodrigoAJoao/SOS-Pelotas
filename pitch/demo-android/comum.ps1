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

# Monitor principal. Com o projetor em "Duplicar" (Win+P), é o que aparece no telão.
function Get-Monitor {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
        return [pscustomobject]@{ X = $b.X; Y = $b.Y; Largura = $b.Width; Altura = $b.Height }
    } catch {
        return [pscustomobject]@{ X = 0; Y = 0; Largura = 1920; Altura = 1080 }
    }
}

# Posição e tamanho da janela: celular em pé, no lado direito, centralizado na altura.
# Valores passados (X, Y, Largura, Altura em pixels) têm prioridade sobre o cálculo.
function Get-Geometria($Monitor, $Tela, [int]$AlturaPct = 80, [int]$MargemPct = 6,
                       [int]$X = -1, [int]$Y = -1, [int]$Largura = 0, [int]$Altura = 0) {
    if ($Altura -gt 0) { $h = $Altura } else { $h = [int][math]::Round($Monitor.Altura * $AlturaPct / 100) }
    if ($Largura -gt 0) { $w = $Largura }
    elseif ($Tela) { $w = [int][math]::Round($h * $Tela.Largura / $Tela.Altura) }
    else { $w = [int][math]::Round($h * 9 / 19.5) }
    if ($X -ge 0) { $px = $X } else { $px = $Monitor.X + $Monitor.Largura - $w - [int][math]::Round($Monitor.Largura * $MargemPct / 100) }
    if ($Y -ge 0) { $py = $Y } else { $py = $Monitor.Y + [int][math]::Round(($Monitor.Altura - $h) / 2) }
    return [pscustomobject]@{ X = $px; Y = $py; Largura = $w; Altura = $h }
}

# ---------- mensagens ----------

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
