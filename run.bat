@echo off
chcp 65001 >nul
title makeebook
cd /d "%~dp0"
if not exist node_modules (
  echo [makeebook] 설치가 안 되어 있어 setup.bat 을 먼저 실행합니다...
  call setup.bat || exit /b 1
)
netstat -ano | findstr /r /c:":3210 .*LISTENING" >nul && (
  echo [makeebook] 이미 실행 중입니다. 브라우저만 엽니다.
  start "" http://localhost:3210
  timeout /t 3 >nul
  goto :eof
)
echo [makeebook] http://localhost:3210 에서 실행합니다. 이 창을 닫으면 종료됩니다.
start "" http://localhost:3210
call npm run dev
