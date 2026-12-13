<#
.SYNOPSIS
Prepara o notebook para espelhar o celular Android: instala o scrcpy (com o adb junto),
cria os atalhos de teclado e confere o celular. Rodar uma vez, com internet.
#>

. (Join-Path $PSScriptRoot 'comum.ps1')

function Install-PorWinget {
    if (-not (Get-Command 'winget' -ErrorAction SilentlyContinue)) {
        Write-Host 'WinGet não encontrado neste Windows. Vou baixar o zip oficial.'
        return
    }
    Write-Host 'Instalando o scrcpy pelo WinGet (o adb vem junto)...'
    $r = Invoke-Nativo 'winget' @('install', '--exact', '--id', 'Genymobile.scrcpy',
                                  '--accept-source-agreements', '--accept-package-agreements', '--silent')
    $r.Saida | Where-Object { $_ -match '\S' } | Select-Object -Last 3 | ForEach-Object { Write-Host "  $_" }
}

function Install-PorZip {
    $arq = $env:PROCESSOR_ARCHITECTURE
    if ($env:PROCESSOR_ARCHITEW6432) { $arq = $env:PROCESSOR_ARCHITEW6432 }
    $zip = $script:ScrcpyZips[$arq]
    if (-not $zip) { $zip = $script:ScrcpyZips['AMD64'] }
    $url = "https://github.com/Genymobile/scrcpy/releases/download/v$($script:ScrcpyVersao)/$($zip.Nome).zip"
    $destino = Join-Path $env:TEMP "$($zip.Nome).zip"

    Write-Host "Baixando $url ..."
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $pp = $ProgressPreference
    $ProgressPreference = 'SilentlyContinue'   # a barra de progresso deixa o download muito lento no 5.1
    try { Invoke-WebRequest -Uri $url -OutFile $destino -UseBasicParsing } finally { $ProgressPreference = $pp }

    $hash = (Get-FileHash -Path $destino -Algorithm SHA256).Hash.ToLower()
    if ($hash -ne $zip.Sha256) {
        Remove-Item $destino -Force
        throw "O arquivo baixado não confere com o publicado pelo scrcpy (SHA-256 diferente). Nada foi instalado."
    }
    New-Item -ItemType Directory -Force -Path $script:PastaZip | Out-Null
    Expand-Archive -Path $destino -DestinationPath $script:PastaZip -Force
    Remove-Item $destino -Force
    Write-Host "Instalado em $script:PastaZip"
}

function New-Atalho([string]$Nome, [string]$Script, [string]$Tecla, [string]$Descricao) {
    $pasta = Join-Path ([Environment]::GetFolderPath('Programs')) 'SOS Pelotas - demo'
    New-Item -ItemType Directory -Force -Path $pasta | Out-Null
    $ws = New-Object -ComObject WScript.Shell
    $lnk = $ws.CreateShortcut((Join-Path $pasta "$Nome.lnk"))
    $lnk.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $lnk.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $Script + '" -Oculto'
    $lnk.WorkingDirectory = $PSScriptRoot
    $lnk.WindowStyle = 7          # abre minimizado: nada pisca no telão
    $lnk.Hotkey = $Tecla
    $lnk.Description = $Descricao
    $lnk.Save()
}

try {
    Write-Host '== 1/3 scrcpy'
    $scrcpy = Find-Scrcpy
    if ($scrcpy) {
        Write-Host "Já instalado: $scrcpy"
    } else {
        Install-PorWinget
        $scrcpy = Find-Scrcpy
        if (-not $scrcpy) { Install-PorZip; $scrcpy = Find-Scrcpy }
        if (-not $scrcpy) { throw 'Não consegui instalar o scrcpy. Veja a seção "Problemas comuns" do LEIA-ME.' }
    }
    $adb = Find-Adb $scrcpy
    if (-not $adb) { throw 'O scrcpy foi instalado, mas o adb não veio junto. Rode este instalador de novo.' }
    $versao = (Invoke-Nativo $scrcpy @('--version')).Saida | Select-Object -First 1
    Write-Host "  $versao"
    Write-Host "  adb: $adb"

    Write-Host ''
    Write-Host '== 2/3 Atalhos de teclado (Menu Iniciar > SOS Pelotas - demo)'
    New-Atalho 'Abrir espelho do celular' (Join-Path $PSScriptRoot 'espelhar.ps1') 'CTRL+ALT+E' 'Abre o celular espelhado por cima dos slides'
    New-Atalho 'Fechar espelho do celular' (Join-Path $PSScriptRoot 'fechar.ps1') 'CTRL+ALT+F' 'Fecha o espelho do celular'
    Write-Host '  Ctrl+Alt+E abre o espelho, Ctrl+Alt+F fecha (funcionam com a apresentação em tela cheia).'
    Write-Host '  Se mover esta pasta de lugar, rode o instalador de novo.'

    Write-Host ''
    Write-Host '== 3/3 Celular'
    try {
        $serial = Resolve-Celular $adb ''
        Write-Host "  Celular pronto: $serial. Teste agora com abrir-espelho.bat." -ForegroundColor Green
    } catch {
        Write-Host '  Ainda sem celular pronto (normal na primeira vez):' -ForegroundColor Yellow
        Write-Host ($_.Exception.Message) -ForegroundColor Yellow
    }
    exit 0
}
catch {
    Show-Mensagem $_.Exception.Message -Erro
    exit 1
}
