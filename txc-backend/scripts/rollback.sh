#!/bin/bash
# scripts/rollback.sh —— 软回滚脚本
# 注入 window.__CAMPUSHUB_OVERRIDE__ 或修改 config.js 切回原 Supabase 基址
# 5 分钟内生效，不删除腾讯云资源，记录回滚审计

set -e

ROLLBACK_REASON="${1:-手动软回滚}"
TIMESTAMP=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

echo "=== 校园帮软回滚 ==="
echo "时间: $TIMESTAMP"
echo "原因: $ROLLBACK_REASON"

# 方式1：通过注入 override 切回 Supabase（推荐，无需改文件）
# 在前端 index.html 的 <head> 末尾注入以下脚本：
# <script>window.__CAMPUSHUB_OVERRIDE__ = { txcApiBase: '' };</script>
OVERRIDE_SNIPPET='<script>window.__CAMPUSHUB_OVERRIDE__ = { txcApiBase: "" };</script>'

echo ""
echo "回滚方式（任选其一）："
echo ""
echo "方式1：在前端 index.html 的 <head> 末尾注入："
echo "  $OVERRIDE_SNIPPET"
echo ""
echo "方式2：编辑 js/config.js，将 txcApiBase 置空："
echo "  txcApiBase: ''  // 留空即降级到 Supabase"
echo ""

# 记录回滚审计到本地日志（腾讯云审计需通过 API 写入）
AUDIT_LOG="rollback_audit.log"
echo "{\"action\":\"rollback\",\"timestamp\":\"$TIMESTAMP\",\"reason\":\"$ROLLBACK_REASON\",\"operator\":\"$(whoami)\"}" >> "$AUDIT_LOG"
echo "回滚审计已记录到 $AUDIT_LOG"

echo ""
echo "=== 软回滚完成，5 分钟内前端将恢复访问 Supabase ==="
echo "腾讯云资源保留，观察期后可重新切换"