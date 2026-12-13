<#
.SYNOPSIS
Fecha o espelho do celular. Pede para fechar normalmente (o celular volta às configurações de antes)
e só força se ele não fechar em 3 segundos.
#>
param([switch]$Oculto)

. (Join-Path $PSScriptRoot 'comum.ps1')

try {
    if (-not (Get-Process -Name 'scrcpy' -ErrorAction SilentlyContinue)) {
        if (-not $Oculto) { Write-Host 'O espelho já estava fechado.' }
        exit 0
    }
    [void](Invoke-Nativo 'taskkill.exe' @('/IM', 'scrcpy.exe'))
    for ($i = 0; $i -lt 6; $i++) {
        Start-Sleep -Milliseconds 500
        if (-not (Get-Process -Name 'scrcpy' -ErrorAction SilentlyContinue)) { break }
    }
    if (Get-Process -Name 'scrcpy' -ErrorAction SilentlyContinue) {
        [void](Invoke-Nativo 'taskkill.exe' @('/F', '/IM', 'scrcpy.exe'))
    }
    if (-not $Oculto) { Write-Host 'Espelho fechado.' }
    exit 0
}
catch {
    Show-Mensagem $_.Exception.Message -Erro -Janela:$Oculto
    exit 1
}
