# setup.ps1 —— 校园帮一键安装脚本（Windows PowerShell）
# 用法：powershell -ExecutionPolicy Bypass -File scripts/setup.ps1
$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Config = Join-Path $Root "js\config.js"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  校园帮 CampusHub 一键安装" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# ---------- 1. 检测 Node.js ----------
Write-Host "[1/5] 检测 Node.js ..."
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($nodeCmd) {
    $nodeVer = node -v
    Write-Host "  ✓ Node.js 已安装：$nodeVer" -ForegroundColor Green
} else {
    Write-Host "  ✗ 未检测到 Node.js" -ForegroundColor Red
    Write-Host "  请先安装 Node.js >= 18：https://nodejs.org/zh-cn/download" -ForegroundColor Yellow
    exit 1
}

# ---------- 2. 安装 Supabase CLI ----------
Write-Host ""
Write-Host "[2/5] 检测 Supabase CLI ..."
$sbCmd = Get-Command supabase -ErrorAction SilentlyContinue
if ($sbCmd) {
    $sbVer = (supabase --version 2>$null) -join " "
    Write-Host "  ✓ Supabase CLI 已安装：$sbVer" -ForegroundColor Green
} else {
    Write-Host "  未检测到 Supabase CLI，开始全局安装 ..."
    npm install -g @supabase/cli
    Write-Host "  ✓ Supabase CLI 安装完成" -ForegroundColor Green
}

# ---------- 3. 检测 config.js 中 supabaseUrl ----------
Write-Host ""
Write-Host "[3/5] 检测 js/config.js 中 supabaseUrl ..."
$configContent = Get-Content $Config -Raw

# 用正则提取 dev 和 prod 的 supabaseUrl
$devMatch = [regex]::Match($configContent, "dev:\s*\{[^}]*supabaseUrl:\s*['""]([^'""]*)['""]")
$prodMatch = [regex]::Match($configContent, "prod:\s*\{[^}]*supabaseUrl:\s*['""]([^'""]*)['""]")
$urlDev = if ($devMatch.Success) { $devMatch.Groups[1].Value } else { "" }
$urlProd = if ($prodMatch.Success) { $prodMatch.Groups[1].Value } else { "" }

if ([string]::IsNullOrWhiteSpace($urlDev) -and [string]::IsNullOrWhiteSpace($urlProd)) {
    # ---------- 5. 未填写：离线模式 ----------
    Write-Host ""
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host "  离线模式（无需 Supabase）" -ForegroundColor Cyan
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "  js/config.js 中 supabaseUrl 为空，将使用离线模式。"
    Write-Host ""
    Write-Host "  接下来："
    Write-Host "    1. 双击 index.html（前台）或 admin.html（后台）"
    Write-Host "    2. 全部功能基于浏览器 localStorage，开箱即用"
    Write-Host ""
    Write-Host "  如需切换为在线模式："
    Write-Host "    1. 登录 https://supabase.com 创建项目"
    Write-Host "    2. 编辑 js/config.js 填入 supabaseUrl 与 supabaseAnonKey"
    Write-Host "    3. 重新执行本脚本"
    Write-Host ""
    exit 0
}

$urlUse = if (-not [string]::IsNullOrWhiteSpace($urlDev)) { $urlDev } else { $urlProd }
Write-Host "  ✓ 检测到 supabaseUrl：$urlUse" -ForegroundColor Green

# ---------- 4. 推送迁移与部署 Edge Functions ----------
Write-Host ""
Write-Host "[4/5] 推送数据库迁移 ..."
Set-Location $Root
supabase db push --linked
if (-not $?) {
    Write-Host "  ✗ db push 失败，请先执行 supabase link --project-ref <你的项目ref>" -ForegroundColor Red
    exit 1
}
Write-Host "  ✓ 数据库迁移完成" -ForegroundColor Green

Write-Host ""
Write-Host "[5/5] 部署 Edge Functions ..."
$funcsDir = Join-Path $Root "supabase\functions"
$funcDirs = Get-ChildItem $funcsDir -Directory
foreach ($funcDir in $funcDirs) {
    $funcName = $funcDir.Name
    if ($funcName -eq "_shared") { continue }
    Write-Host "  → 部署 $funcName ..."
    supabase functions deploy $funcName --no-verify-jwt 2>&1 | Out-Null
    if (-not $?) {
        Write-Host "  ! $funcName 部署失败，跳过" -ForegroundColor Yellow
    }
}
Write-Host "  ✓ Edge Functions 部署完成" -ForegroundColor Green

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  在线模式部署完成" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "  接下来："
Write-Host "    1. 执行 node scripts/create-admin.mjs 初始化管理员（见 scripts/README.md）"
Write-Host "    2. 双击 index.html，前端自动切换为在线模式"
Write-Host ""