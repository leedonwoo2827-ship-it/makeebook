@echo off
chcp 65001 >nul
title makeebook
cd /d "%~dp0"
if not exist node_modules (
  echo [makeebook] 처음 실행: 패키지를 설치합니다...
  call npm install || goto :err
  call npm run setup || goto :err
)
echo [makeebook] http://localhost:3210 에서 실행합니다. 이 창을 닫으면 종료됩니다.
start "" http://localhost:3210
call npm run dev
goto :eof
:err
echo 설치 중 오류가 발생했습니다.
pause
