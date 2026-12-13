<#
.SYNOPSIS
Abre o espelho do celular Android (scrcpy) no lado direito da tela, por cima dos slides.

.EXAMPLE
.\espelhar.ps1                 # celular com 80% da altura da tela, no lado direito
.\espelhar.ps1 -ComBorda       # com moldura, para conferir a posição no projetor
.\espelhar.ps1 -AlturaPct 70 -MargemPct 10
.\espelhar.ps1 -X 1400 -Y 100 -Altura 860
#>
param(
    [int]$AlturaPct = 80,      # altura do celular, em % da altura da tela
    [int]$MargemPct = 6,       # distância da borda direita, em % da largura da tela
    [int]$X = -1,              # posição e tamanho fixos, em pixels (passam por cima do cálculo)
    [int]$Y = -1,
    [int]$Largura = 0,
    [int]$Altura = 0,
    [switch]$ComBorda,         # janela com moldura (para ajustar); sem isso, sem moldura
    [string]$Serial,           # só se houver mais de um celular conectado
    [switch]$Oculto            # usado pelo atalho de teclado: erros em caixa de mensagem
)

. (Join-Path $PSScriptRoot 'comum.ps1')

function Start-Espelho([string]$Scrcpy, [string]$Adb, [string[]]$Argumentos) {
    # O scrcpy é programa de console. Rodando por um cmd escondido, aparece só a janela do celular,
    # e o que ele escreve vai para um arquivo de log, lido se der erro.
    $partes = @('"' + $Scrcpy + '"') + @($Argumentos | ForEach-Object { '"' + $_ + '"' })
    $linha = ($partes -join ' ') + ' > "' + $script:LogEspelho + '" 2>&1'
    $env:ADB = $Adb   # o scrcpy usa o mesmo adb que conferiu o celular
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = Join-Path $env:SystemRoot 'System32\cmd.exe'
    $psi.Arguments = '/d /s /c "' + $linha + '"'
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.WorkingDirectory = Split-Path $Scrcpy
    $p = [System.Diagnostics.Process]::Start($psi)

    # Se o scrcpy fechar nos primeiros segundos, algo deu errado.
    for ($i = 0; $i -lt 12; $i++) {
        Start-Sleep -Milliseconds 500
        if ($p.HasExited) { break }
    }
    if ($p.HasExited) {
        $log = ''
        if (Test-Path $script:LogEspelho) {
            $log = (Get-Content $script:LogEspelho -Tail 8 -ErrorAction SilentlyContinue) -join "`n"
        }
        throw "O espelho fechou logo depois de abrir.`n`n$log"
    }
}

try {
    $scrcpy = Find-Scrcpy
    if (-not $scrcpy) { throw 'O scrcpy não está instalado. Rode instalar.bat antes (precisa de internet).' }
    $adb = Find-Adb $scrcpy
    if (-not $adb) { throw 'O adb não foi encontrado junto do scrcpy. Rode instalar.bat de novo.' }

    if (Get-Process -Name 'scrcpy' -ErrorAction SilentlyContinue) {
        if (-not $Oculto) { Write-Host 'O espelho já está aberto.' }
        exit 0
    }

    $serial = Resolve-Celular $adb $Serial
    $tela = Get-TelaCelular $adb $serial
    $geo = Get-Geometria -Monitor (Get-Monitor) -Tela $tela -AlturaPct $AlturaPct -MargemPct $MargemPct `
                         -X $X -Y $Y -Largura $Largura -Altura $Altura

    $argumentos = @(
        "--serial=$serial",
        '--window-title=SOS Pelotas',
        "--window-x=$($geo.X)",
        "--window-y=$($geo.Y)",
        "--window-width=$($geo.Largura)",
        "--window-height=$($geo.Altura)",
        '--always-on-top',        # fica por cima da apresentação em tela cheia
        '--show-touches',         # mostra no telão onde o dedo toca o celular
        '--stay-awake',           # a tela do celular não apaga enquanto está no cabo
        '--no-audio',             # som do celular não sai no notebook
        '--disable-screensaver'   # a proteção de tela do notebook não liga
    )
    if (-not $ComBorda) { $argumentos += '--window-borderless' }

    if (-not $Oculto) {
        Write-Host "Celular $serial | janela em x=$($geo.X) y=$($geo.Y), $($geo.Largura)x$($geo.Altura) px"
    }
    Start-Espelho $scrcpy $adb $argumentos
    if (-not $Oculto) { Write-Host 'Espelho aberto. Para fechar: fechar-espelho.bat ou Ctrl+Alt+F.' }
    exit 0
}
catch {
    Show-Mensagem $_.Exception.Message -Erro -Janela:$Oculto
    exit 1
}
