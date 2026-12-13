<#
.SYNOPSIS
Abre o espelho do celular Android (scrcpy) por cima dos slides, dentro da moldura de celular
do slide da demo (no centro da tela).

Com -AltTab, o espelho abre como janela comum, na mesma posição: fica atrás da apresentação
em tela cheia e o Alt+Tab alterna entre os slides e o celular.

.EXAMPLE
.\espelhar.ps1                              # dentro da moldura do slide
.\espelhar.ps1 -TamanhoPct 96               # um pouco menor que a tela da moldura
.\espelhar.ps1 -DeslocaX 4 -DeslocaY -6     # ajuste fino, em pixels
.\espelhar.ps1 -ComBorda                    # janela com borda, para conferir a posição
.\espelhar.ps1 -X 745 -Y 75 -Altura 930     # posição fixa, em pixels (a moldura em 1920 x 1080)
.\espelhar.ps1 -NaDireita                   # sem a moldura: no lado direito da tela
.\espelhar.ps1 -AltTab                      # janela comum: o Alt+Tab alterna slides e celular
#>
param(
    [int]$TamanhoPct = 100,    # tamanho em relação à tela da moldura (100 = encaixa)
    [int]$DeslocaX = 0,        # ajuste fino em pixels: positivo vai para a direita
    [int]$DeslocaY = 0,        # ajuste fino em pixels: positivo vai para baixo
    [switch]$NaDireita,        # sem a moldura: celular no lado direito da tela
    [int]$AlturaPct = 80,      # com -NaDireita: altura do celular, em % da altura da tela
    [int]$MargemPct = 6,       # com -NaDireita: distância da borda direita, em % da largura
    [int]$X = -1,              # posição e tamanho fixos, em pixels (passam por cima do cálculo)
    [int]$Y = -1,
    [int]$Largura = 0,
    [int]$Altura = 0,
    [switch]$AltTab,           # não fica sempre por cima: o Alt+Tab alterna slides e celular
    [switch]$ComBorda,         # janela com borda (para ajustar); sem isso, sem borda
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
        if (-not $Oculto) {
            Write-Host 'O espelho já está aberto. Para trocar de modo, feche antes (fechar-espelho.bat ou Ctrl+Alt+F).'
        }
        exit 0
    }

    $serial = Resolve-Celular $adb $Serial
    $tela = Get-TelaCelular $adb $serial
    $geo = Get-Geometria -Monitor (Get-Monitor) -Tela $tela -TamanhoPct $TamanhoPct `
                         -DeslocaX $DeslocaX -DeslocaY $DeslocaY -NaDireita:$NaDireita `
                         -AlturaPct $AlturaPct -MargemPct $MargemPct `
                         -X $X -Y $Y -Largura $Largura -Altura $Altura

    $argumentos = @(
        "--serial=$serial",
        '--window-title=SOS Pelotas',
        "--window-x=$($geo.X)",
        "--window-y=$($geo.Y)",
        "--window-width=$($geo.Largura)",
        "--window-height=$($geo.Altura)",
        '--show-touches',         # mostra no telão onde o dedo toca o celular
        '--stay-awake',           # a tela do celular não apaga enquanto está no cabo
        '--no-audio',             # som do celular não sai no notebook
        '--disable-screensaver'   # a proteção de tela do notebook não liga
    )
    # Sempre por cima: aparece sobre a apresentação em tela cheia e só some ao fechar.
    # Com -AltTab é uma janela comum: fica atrás dos slides até ser chamada com Alt+Tab.
    if (-not $AltTab) { $argumentos += '--always-on-top' }
    if (-not $ComBorda) { $argumentos += '--window-borderless' }

    if (-not $Oculto) {
        Write-Host "Celular $serial | janela em x=$($geo.X) y=$($geo.Y), $($geo.Largura)x$($geo.Altura) px"
    }
    Start-Espelho $scrcpy $adb $argumentos
    if (-not $Oculto) {
        if ($AltTab) {
            Write-Host 'Espelho aberto em modo Alt+Tab: ele não fica por cima dos slides.'
            Write-Host 'Inicie a apresentação. Alt+Tab traz o celular; Alt+Tab de novo volta para os slides.'
        } else {
            Write-Host 'Espelho aberto. Para fechar: fechar-espelho.bat ou Ctrl+Alt+F.'
        }
    }
    exit 0
}
catch {
    Show-Mensagem $_.Exception.Message -Erro -Janela:$Oculto
    exit 1
}
