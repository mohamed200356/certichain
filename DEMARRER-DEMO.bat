@echo off
chcp 65001 >nul
title CertiChain - demo locale
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js est requis : installez la version LTS depuis https://nodejs.org puis relancez.
  pause
  exit /b 1
)
if not exist "tests\node_modules\hardhat\package.json" (
  echo Premiere utilisation : installation des dependances, Internet requis...
  pushd tests
  call npm ci --no-audit --no-fund
  if errorlevel 1 (
    echo L'installation a echoue. Verifiez la connexion Internet puis relancez.
    popd
    pause
    exit /b 1
  )
  popd
)
node demo\server.js %*
pause
