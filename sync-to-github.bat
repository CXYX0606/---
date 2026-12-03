@echo off
chcp 65001 >nul
title 校园帮 → GitHub 同步
cd /d "D:\project2.0\校园帮"

echo ============================================
echo   校园帮 CampusHub → GitHub 同步
echo ============================================
echo.

echo [1/3] 检查改动...
git add -A
git diff --cached --quiet
if %errorlevel%==0 (
    echo.
    echo ✓ 没有新改动，已是最新状态。
    echo.
    pause
    exit /b 0
)

echo [2/3] 提交...
for /f "tokens=2 delims==" %%a in ('wmic os get localdatetime /value') do set ldt=%%a
set datetime=%ldt:~0,4%-%ldt:~4,2%-%ldt:~6,2% %ldt:~8,2%:%ldt:~10,2%
git -c user.name="筑梦创新队" -c user.email="2823583464@qq.com" commit -m "sync: 自动同步 %datetime%"
if %errorlevel% neq 0 (
    echo ✗ 提交失败！
    pause
    exit /b 1
)

echo [3/3] 推送到 GitHub...
git push origin main
if %errorlevel% neq 0 (
    echo.
    echo ✗ 推送失败！可能是网络问题，请稍后重试。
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