# Simulador de Ondas

Refatoracao do simulador web com arquitetura modular e empacotamento desktop via Electron.

## Estrutura

- `index.html`, `metricas.html`, `progresso.html`: telas do simulador
- `assets/js/shared/`: utilitarios compartilhados
- `electron/`: bootstrap desktop
- `release/`: saida dos builds (`.exe`)

## Requisitos

- Node.js 20+ (recomendado LTS)
- npm 10+

## Rodar local (desktop)

```powershell
npm install
npm start
```

## Gerar executavel

Instalador (`.exe`):

```powershell
npm run dist:installer
```

Portatil (`.exe` sem instalacao):

```powershell
npm run dist:portable
```

Ambos:

```powershell
npm run dist
```

Atalho em PowerShell para gerar o portatil:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\gerar-exe-portatil.ps1
```

Os arquivos gerados ficam em `release/`.
