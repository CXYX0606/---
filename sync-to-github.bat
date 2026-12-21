@echo off
setlocal EnableExtensions
chcp 65001 >nul
title CampusHub Sync to GitHub
cd /d "%~dp0"

set "MSGFILE=%TEMP%\campushub-commit-msg.txt"

echo ============================================
echo   CampusHub -^> GitHub Sync
echo ============================================
echo.

echo [1/4] Checking changes...
git add -A
git diff --cached --quiet
if not errorlevel 1 goto nochanges

echo [2/4] Committing...
set "MSG=%~1"
if not defined MSG goto automessage
>"%MSGFILE%" echo %~1
goto docommit

:automessage
powershell -NoProfile -Command "Set-Content -LiteralPath '%MSGFILE%' -Value ('sync: auto sync ' + (Get-Date -Format yyyy-MM-dd_HHmm)) -Encoding ASCII" >nul 2>nul
if not exist "%MSGFILE%" >"%MSGFILE%" echo sync: auto sync

:docommit
git commit -F "%MSGFILE%"
if errorlevel 1 (
    echo X Commit failed!
    pause
    exit /b 1
)

goto checkpush

:nochanges
echo   No new changes to commit

:checkpush
echo [3/4] Check pending pushes...
set "AHEAD=0"
for /f %%i in ('git rev-list --count origin/main..HEAD 2^>nul') do set "AHEAD=%%i"
if "%AHEAD%"=="0" (
    echo.
    echo OK - Already up to date, no push needed.
    echo.
    pause
    exit /b 0
)
echo   %AHEAD% commit(s) pending push

echo [4/4] Pushing to GitHub...
git push origin main
if errorlevel 1 goto mirror

echo.
echo ============================================
echo  OK - Sync success! GitHub Pages updates in 1-2 min
echo  URL: https://cxyx0606.github.io/---/
echo ============================================
pause
exit /b 0

:mirror
echo.
echo X Direct push failed (network issue). Trying mirror...
echo.
git push https://kkgithub.com/CXYX0606/---.git main
if errorlevel 1 goto failed

echo.
echo OK - Pushed via mirror! GitHub Pages updates in 1-2 min
pause
exit /b 0

:failed
echo.
echo X Both direct and mirror push failed.
echo   Try: 1) mobile hotspot  2) GitHub Desktop  3) retry later
echo.
pause
exit /b 1
