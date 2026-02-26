$ErrorActionPreference = "Stop"

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  throw "npm nao encontrado. Instale o Node.js LTS antes de continuar."
}

Write-Host "Instalando dependencias..."
npm install

Write-Host "Gerando executavel portatil..."
npm run dist:portable

Write-Host "Concluido. Verifique a pasta release/."
