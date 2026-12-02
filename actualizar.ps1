# PRISMAL MESH. Todos los derechos reservados.
# actualizar.ps1: actualiza FullStatus desde GitHub, lo compila y abre el instalador (Windows).
#
# Uso (PowerShell, dentro de la carpeta del proyecto):
#   powershell -ExecutionPolicy Bypass -File .\actualizar.ps1            # actualizar + compilar + abrir instalador
#   powershell -ExecutionPolicy Bypass -File .\actualizar.ps1 -Probar    # actualizar + abrir la app SIN instalar
#
# Requisitos: Git y Node.js instalados. Cierra FullStatus antes de instalar: el instalador lo pide.
param([switch]$Probar)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "1/4  Actualizando desde GitHub..." -ForegroundColor Cyan
# Si hay cambios locales sin subir, se guardan aparte (git stash) para que el pull no falle ni se pierdan.
$respaldo = $false
if (git status --porcelain) {
  Write-Host "     Hay cambios locales: se guardan en un respaldo (git stash) y se restauran después de actualizar." -ForegroundColor Yellow
  git stash push -u -m ("respaldo automatico " + (Get-Date -Format "yyyy-MM-dd HH:mm"))
  if ($LASTEXITCODE -ne 0) { throw "No se pudo guardar el respaldo de tus cambios locales; no se actualiza para no perderlos." }
  $respaldo = $true
}
git pull
$pullOk = ($LASTEXITCODE -eq 0)
if ($respaldo) {
  git stash pop
  if ($LASTEXITCODE -ne 0) {
    Write-Host "     AVISO: no se pudieron restaurar tus cambios locales (conflicto). Siguen guardados en 'git stash list'; recupéralos con 'git stash pop'." -ForegroundColor Red
  }
}
if (-not $pullOk) { throw "git pull falló. Revisa el mensaje de arriba." }

Write-Host "2/4  Instalando dependencias..." -ForegroundColor Cyan
npm install

if ($Probar) {
  Write-Host "3/4  Abriendo FullStatus (modo prueba, sin instalar)..." -ForegroundColor Cyan
  npm run start:windows
  exit
}

Write-Host "3/4  Compilando el instalador de Windows..." -ForegroundColor Cyan
npm run dist:windows

Write-Host "4/4  Abriendo el instalador..." -ForegroundColor Cyan
$setup = Get-ChildItem -Path "dist" -Filter "FullStatus Setup *.exe" |
         Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $setup) { throw "No se encontró el instalador en la carpeta dist." }
Start-Process $setup.FullName
