$ErrorActionPreference = 'Stop'
$backend = $PSScriptRoot
$frontend = Join-Path (Split-Path -Parent $backend) 'frontend'
$api = $null

function InstalarDependencias($carpeta) {
  Push-Location -LiteralPath $carpeta
  try {
    & npm.cmd install --no-save --prefer-offline --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "Fallo la instalacion de dependencias en $carpeta." }
  } finally { Pop-Location }
}

try {
  $node = (Get-Command node.exe -ErrorAction Stop).Source
  if (-not (Test-Path -LiteralPath (Join-Path $backend '.env'))) {
    throw 'Falta backend\.env. En una instalacion nueva, configura PostgreSQL con montar-base.bat. Si ya tienes datos, restaura la configuracion de esa base.'
  }
  & $node -e "const [major,minor]=process.versions.node.split('.').map(Number); process.exit(major>22 || (major===22 && minor>=13) ? 0 : 1)"
  if ($LASTEXITCODE -ne 0) { throw 'Usa Node.js 22.13 o superior. Se recomienda Node.js 24 LTS.' }

  Push-Location -LiteralPath $backend
  try { $puerto = [int](& $node --env-file=.env -p 'process.env.PORT || 4000') }
  finally { Pop-Location }
  if ($puerto -le 0 -or $puerto -gt 65535) { throw 'Revisa PORT en backend\.env.' }
  $ocupados = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port
  foreach ($p in @($puerto, 5173)) {
    if ($ocupados -contains $p) { throw "El puerto $p ya esta ocupado. Cierra la ventana anterior de la API o del portal y vuelve a abrir iniciar.bat." }
  }

  Write-Host 'Comprobando dependencias de la API y del portal...'
  InstalarDependencias $backend
  InstalarDependencias $frontend

  $env:RVR_INICIO_LOCAL = [guid]::NewGuid().ToString()
  $api = Start-Process -FilePath $node -ArgumentList '--watch','--import','tsx','src/server.ts' -WorkingDirectory $backend -NoNewWindow -PassThru
  Write-Host 'Preparando la base de datos...'
  $lista = $false
  for ($intento = 0; $intento -lt 60; $intento++) {
    if ($api.HasExited) { throw 'La API se detuvo. Revisa el mensaje de arriba.' }
    try {
      $salud = Invoke-RestMethod -Uri "http://localhost:$puerto/api/salud" -TimeoutSec 2
      if ($salud.ok -and $salud.inicioLocal -eq $env:RVR_INICIO_LOCAL) { $lista = $true; break }
    } catch { }
    Start-Sleep -Seconds 1
  }
  if (-not $lista) { throw 'La API no quedo lista. Revisa el error de PostgreSQL o de migracion de arriba y la conexion en backend\.env.' }

  Write-Host 'API lista. Portal en http://localhost:5173. Presiona Ctrl+C para cerrar.'
  Push-Location -LiteralPath $frontend
  try {
    & $node node_modules/vite/bin/vite.js --port 5173 --strictPort
    if ($LASTEXITCODE -ne 0) { throw 'El portal se detuvo.' }
  } finally { Pop-Location }
} catch {
  Write-Host "[X] $($_.Exception.Message)" -ForegroundColor Red
  exit 1
} finally {
  if ($api -and -not $api.HasExited) {
    # Cierra solamente el supervisor que abrimos y su proceso de desarrollo.
    & taskkill.exe /PID $api.Id /T /F *> $null
  }
}
