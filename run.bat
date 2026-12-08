@echo off
setlocal
cd /d "%~dp0"

if not exist "node_modules" (
  echo Installing local project dependencies...
  call npm install
  if errorlevel 1 (
    echo Failed to install dependencies.
    pause
    exit /b 1
  )
)

set VALLEYYIELD_OPEN=true
echo Starting ValleyYield local server and web client...
call npm run dev
