@echo off
chcp 65001 >nul
title 校园帮 → GitHub 同步
cd /d "D:\project2.0\校园帮"

echo ============================================
echo   校园帮 CampusHub → GitHub 同步
echo ============================================
echo.

echo [1/4] 检查改动...
git add -A
git diff --cached --quiet
if %errorlevel%==0 (
    echo   没有新改动需要提交
) else (
    echo [2/4] 提交...
    for /f "tokens=2 delims==" %%a in ('wmic os get localdatetime /value') do set ldt=%%a
    set datetime=%ldt:~0,4%-%ldt:~4,2%-%ldt:~6,2% %ldt:~8,2%:%ldt:~10,2%
    git -c user.name="筑梦创新队" -c user.email="2823583464@qq.com" commit -m "sync: 自动同步 %datetime%"
    if %errorlevel% neq 0 (
        echo ✗ 提交失败！
        pause
        exit /b 1
    )
)

echo [3/4] 检查是否需要推送...
REM 检查本地是否领先远程（有未推送的 commit）
for /f %%i in ('git rev-list --count origin/main..HEAD') do set ahead=%%i
if "%ahead%"=="0" (
    echo.
    echo ✓ 已是最新状态，无需推送。
    echo.
    pause
    exit /b 0
)
echo   有 %ahead% 个提交待推送

echo [4/4] 推送到 GitHub...
git push origin main
if %errorlevel% neq 0 (
    echo.
    echo ✗ 推送失败！可能是网络问题，请稍后重试。
    echo   也可在 Git Bash 手动执行: git push origin main
    pause
    exit /b 1
)

echo.
echo ============================================
echo  ✓ 同步成功！GitHub Pages 将在 1-2 分钟后更新
echo  网址: https://cxyx0606.github.io/---/
echo ============================================
echo.
pause