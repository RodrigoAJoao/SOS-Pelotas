<#
.SYNOPSIS
Plano B sem Wi-Fi: o celular usa o servidor que roda no notebook, pelo cabo USB (adb reverse).

.DESCRIPTION
Com o servidor local rodando (cd sos-pelotas; npm run start:sem-ia), o endereço
http://localhost:8787 no Chrome do celular abre o app servido pelo notebook, sem internet nenhuma.
Antes de mostrar o "sem internet", rode com -Desligar: senão o celular continua falando com o
notebook pelo cabo, mesmo em modo avião, e a prova não vale.

.EXAMPLE
.\servidor-pelo-cabo.ps1             # liga
.\servidor-pelo-cabo.ps1 -Desligar   # desliga
#>
param(
    [switch]$Desligar,
    [int]$Porta = 8787,
    [string]$Serial
)

. (Join-Path $PSScriptRoot 'comum.ps1')

function Test-Porta([int]$P) {
    $c = New-Object System.Net.Sockets.TcpClient
    try {
        $t = $c.ConnectAsync('127.0.0.1', $P)
        return ($t.Wait(1500) -and $c.Connected)
    } catch {
        return $false
    } finally {
        $c.Close()
    }
}

try {
    $scrcpy = Find-Scrcpy
    $adb = Find-Adb $scrcpy
    if (-not $adb) { throw 'O adb não foi encontrado. Rode instalar.bat antes.' }
    $serial = Resolve-Celular $adb $Serial

    if ($Desligar) {
        [void](Invoke-Nativo $adb @('-s', $serial, 'reverse', '--remove', "tcp:$Porta"))
        Write-Host 'Desligado: o celular não alcança mais o notebook pelo cabo.'
        Write-Host 'Agora o modo avião vale como prova de que o app funciona sem internet.'
        exit 0
    }

    $r = Invoke-Nativo $adb @('-s', $serial, 'reverse', "tcp:$Porta", "tcp:$Porta")
    if ($r.Codigo -ne 0) { throw ("Não consegui ligar o servidor pelo cabo:`n" + ($r.Saida -join "`n")) }
    Write-Host "Ligado: no Chrome do celular, abra http://localhost:$Porta"
    if (Test-Porta $Porta) {
        Write-Host "O servidor do notebook está respondendo na porta $Porta."
    } else {
        Write-Host "Atenção: nada responde na porta $Porta do notebook. Em outro terminal:" -ForegroundColor Yellow
        Write-Host '  cd sos-pelotas' -ForegroundColor Yellow
        Write-Host '  npm run start:sem-ia' -ForegroundColor Yellow
    }
    Write-Host 'Antes de mostrar o modo avião, rode servidor-pelo-cabo-desligar.bat.'
    exit 0
}
catch {
    Show-Mensagem $_.Exception.Message -Erro
    exit 1
}
