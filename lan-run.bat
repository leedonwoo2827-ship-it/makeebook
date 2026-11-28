@echo off
chcp 65001 >nul
title makeebook - 회사 네트워크 공유
cd /d "%~dp0"

rem ───────────────────────────────────────────────
rem  회사 사람들이 자기 PC 브라우저로 볼 수 있게 이 PC에서 makeebook을 띄운다.
rem  - 포트 3300 (run.bat 의 3210 과 따로 돌아간다)
rem  - 다른 PC에서는 보기·가져오기·조판·내보내기만 되고, AI 집필과 책 삭제는 이 PC에서만 된다
rem  - 비밀번호를 걸려면 아래 LAN_PASSWORD 에 값을 넣는다 (비워 두면 비밀번호 없음)
rem  - 코드를 고친 뒤에는  lan-run.bat rebuild  로 다시 빌드한다
rem ───────────────────────────────────────────────
set LAN_PASSWORD=
set PORT=3300

set LAN_MODE=1
set NEXT_DIST_DIR=.next-lan

if not exist node_modules (
  echo [makeebook] 설치가 안 되어 있어 setup.bat 을 먼저 실행합니다...
  call setup.bat || exit /b 1
)

rem 이미 켜져 있으면 주소만 보여 준다
netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul && (
  echo [makeebook] 이미 %PORT% 포트에서 실행 중입니다.
  goto :showip
)

rem 처음 한 번(또는 rebuild)만 빌드한다 (약 1분)
if /i "%~1"=="rebuild" if exist "%NEXT_DIST_DIR%" rmdir /s /q "%NEXT_DIST_DIR%"
if not exist "%NEXT_DIST_DIR%\BUILD_ID" (
  echo [makeebook] 공유용 빌드를 만듭니다. 처음 한 번만 1분쯤 걸립니다...
  call npx next build || goto :err
)

rem 윈도우 방화벽에서 포트 열기 (처음 한 번, 관리자 권한 창이 뜨면 "예")
netsh advfirewall firewall show rule name="makeebook LAN %PORT%" >nul 2>nul
if errorlevel 1 (
  echo [makeebook] 방화벽에서 %PORT% 포트를 엽니다. 관리자 권한을 묻는 창이 뜨면 "예"를 누르세요.
  powershell -NoProfile -Command "Start-Process netsh -Verb RunAs -Wait -ArgumentList 'advfirewall firewall add rule name=\"makeebook LAN %PORT%\" dir=in action=allow protocol=TCP localport=%PORT% profile=domain,private'"
)

:showip
echo.
echo ============================================================
echo   회사 사람들은 아래 주소 중 하나로 접속하세요 (같은 네트워크)
echo.
for /f "usebackq delims=" %%a in (`powershell -NoProfile -Command "Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' -and $_.InterfaceAlias -notmatch 'vEthernet|VirtualBox|VMware|Loopback|WSL|Docker' } | ForEach-Object { $_.IPAddress }"`) do echo     http://%%a:%PORT%
echo.
echo   이 PC에서는  http://localhost:%PORT%
if defined LAN_PASSWORD echo   비밀번호: %LAN_PASSWORD%   (아이디 칸은 아무거나)
echo   이 창을 닫으면 공유가 꺼집니다.
echo ============================================================
echo.
netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul && (pause & goto :eof)

call npx next start -p %PORT% -H 0.0.0.0
goto :eof

:err
echo.
echo 빌드 중 오류가 발생했습니다. 위 메시지를 확인하세요.
pause
exit /b 1
