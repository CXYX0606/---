#!/usr/bin/env bash
# setup.sh —— 校园帮一键安装脚本（macOS / Linux / Git Bash）
# 用法：bash scripts/setup.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONFIG="$ROOT/js/config.js"

echo "========================================"
echo "  校园帮 CampusHub 一键安装"
echo "========================================"
echo ""

# ---------- 1. 检测 Node.js ----------
echo "[1/5] 检测 Node.js ..."
if command -v node >/dev/null 2>&1; then
  NODE_VER=$(node -v)
  echo "  ✓ Node.js 已安装：$NODE_VER"
else
  echo "  ✗ 未检测到 Node.js"
  echo "  请先安装 Node.js ≥ 18：https://nodejs.org/zh-cn/download"
  exit 1
fi

# ---------- 2. 安装 Supabase CLI ----------
echo ""
echo "[2/5] 检测 Supabase CLI ..."
if command -v supabase >/dev/null 2>&1; then
  echo "  ✓ Supabase CLI 已安装：$(supabase --version 2>/dev/null || echo '未知版本')"
else
  echo "  未检测到 Supabase CLI，开始全局安装 ..."
  npm install -g @supabase/cli
  echo "  ✓ Supabase CLI 安装完成"
fi

# ---------- 3. 检测 config.js 中 supabaseUrl ----------
echo ""
echo "[3/5] 检测 js/config.js 中 supabaseUrl ..."
URL_DEV=$(grep -A1 'dev:' "$CONFIG" | grep 'supabaseUrl' | head -1 | sed -E "s/.*supabaseUrl:[[:space:]]*['\"]([^'\"]+)['\"].*/\1/")
URL_PROD=$(grep -A1 'prod:' "$CONFIG" | grep 'supabaseUrl' | head -1 | sed -E "s/.*supabaseUrl:[[:space:]]*['\"]([^'\"]+)['\"].*/\1/")

if [[ -z "$URL_DEV" && -z "$URL_PROD" ]]; then
  # ---------- 5. 未填写：离线模式 ----------
  echo ""
  echo "========================================"
  echo "  离线模式（无需 Supabase）"
  echo "========================================"
  echo ""
  echo "  js/config.js 中 supabaseUrl 为空，将使用离线模式。"
  echo ""
  echo "  接下来："
  echo "    1. 双击 index.html（前台）或 admin.html（后台）"
  echo "    2. 全部功能基于浏览器 localStorage，开箱即用"
  echo ""
  echo "  如需切换为在线模式："
  echo "    1. 登录 https://supabase.com 创建项目"
  echo "    2. 编辑 js/config.js 填入 supabaseUrl 与 supabaseAnonKey"
  echo "    3. 重新执行本脚本"
  echo ""
  exit 0
fi

URL_USE="${URL_DEV:-$URL_PROD}"
echo "  ✓ 检测到 supabaseUrl：$URL_USE"

# ---------- 4. 推送迁移与部署 Edge Functions ----------
echo ""
echo "[4/5] 推送数据库迁移 ..."
cd "$ROOT"
supabase db push --linked || {
  echo "  ✗ db push 失败，请先执行 supabase link --project-ref <你的项目ref>"
  exit 1
}
echo "  ✓ 数据库迁移完成"

echo ""
echo "[5/5] 部署 Edge Functions ..."
FUNCS_DIR="$ROOT/supabase/functions"
for func_dir in "$FUNCS_DIR"/*/; do
  func_name=$(basename "$func_dir")
  if [[ "$func_name" == "_shared" ]]; then
    continue
  fi
  echo "  → 部署 $func_name ..."
  supabase functions deploy "$func_name" --no-verify-jwt || echo "  ! $func_name 部署失败，跳过"
done
echo "  ✓ Edge Functions 部署完成"

echo ""
echo "========================================"
echo "  在线模式部署完成"
echo "========================================"
echo ""
echo "  接下来："
echo "    1. 执行 node scripts/create-admin.mjs 初始化管理员（见 scripts/README.md）"
echo "    2. 双击 index.html，前端自动切换为在线模式"
echo ""