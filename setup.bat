@echo off
chcp 65001 >nul
title makeebook 설치
cd /d "%~dp0"
echo ============================================
echo  makeebook 설치 (처음 한 번만)
echo ============================================
where node >nul 2>nul || (echo [오류] Node.js 20 이상이 필요합니다: https://nodejs.org & goto :err)
echo [1/3] 패키지 설치 (npm install)...
call npm install || goto :err
echo [2/3] Chromium + 포터블 JRE + EPUBCheck 설치...
call npm run setup || goto :err
echo [3/3] AI 로그인 확인...
where claude >nul 2>nul && (echo   - Claude Code: 설치됨 ^(로그인 안 했으면 'claude' 실행 후 로그인^)) || echo   - Claude Code: 없음 ^(npm i -g @anthropic-ai/claude-code^)
where codex >nul 2>nul && (echo   - Codex CLI : 설치됨 ^(로그인 안 했으면 'codex login'^)) || echo   - Codex CLI : 없음 ^(선택 사항: npm i -g @openai/codex^)
echo.
echo 설치 완료. 이제 run.bat 을 실행하세요.
pause
goto :eof
:err
echo.
echo 설치 중 오류가 발생했습니다. 위 메시지를 확인하세요.
pause
exit /b 1
