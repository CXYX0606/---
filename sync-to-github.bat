@echo off
title CampusHub Sync to GitHub
cd /d "D:\project2.0\校园帮"

echo ============================================
echo   CampusHub -^> GitHub Sync
echo ============================================
echo.

echo [1/4] Checking changes...
git add -A
git diff --cached --quiet
if %errorlevel%==0 (
    echo   No new changes to commit
) else (
    echo [2/4] Committing...
    set datetime=
    for /f "delims=" %%t in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HH:mm" 2^>nul') do set datetime=%%t
    if "%datetime%"=="" set datetime=manual
    git -c user.name="筑梦创新队" -c user.email="2823583464@qq.com" commit -m "sync: auto sync %datetime%"
    if %errorlevel% neq 0 (
        echo X Commit failed!
        pause
        exit /b 1
    )
)

echo [3/4] Check pending pushes...
for /f %%i in ('git rev-list --count origin/main..HEAD') do set ahead=%%i
if "%ahead%"=="0" (
    echo.
    echo OK - Already up to date, no push needed.
    echo.
    pause
    exit /b 0
)
echo   %ahead% commit(s) pending push

echo [4/4] Pushing to GitHub...
git push origin main
if %errorlevel%==0 (
    echo.
    echo ============================================
    echo  OK - Sync success! GitHub Pages updates in 1-2 min
    echo  URL: https://cxyx0606.github.io/---/
    echo ============================================
    pause
    exit /b 0
)

echo.
echo X Push failed (network issue). Trying mirror...
echo.
git push https://kkgithub.com/CXYX0606/---.git main
if %errorlevel%==0 (
    echo.
    echo OK - Pushed via mirror! GitHub Pages updates in 1-2 min
    pause
    exit /b 0
)

echo.
echo X Both direct and mirror push failed.
echo   Try: 1) mobile hotspot  2) GitHub Desktop  3) retry later
echo.
pause