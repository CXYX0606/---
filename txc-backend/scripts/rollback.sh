#!/bin/bash
# scripts/rollback.sh —— 前端代码回滚提示
# Supabase 兜底通道已移除；如需回退本次清理，使用 git 标签 pre-supabase-cleanup。
# 本脚本仅打印操作步骤并记录回滚审计，不修改任何线上资源。

set -e

ROLLBACK_REASON="${1:-手动回滚}"
TIMESTAMP=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

echo "=== 校园帮前端回滚 ==="
echo "时间: $TIMESTAMP"
echo "原因: $ROLLBACK_REASON"
echo ""
echo "回滚方式（任选其一）："
echo ""
echo "方式1：仅回退本次 Supabase 清理涉及的文件："
echo "  git checkout pre-supabase-cleanup -- js/ deploy/js/ docs/js/"
echo ""
echo "方式2：整体回到清理前状态（会丢弃当前工作区改动，谨慎）："
echo "  git stash && git checkout pre-supabase-cleanup"
echo ""

# 记录回滚审计到本地日志
AUDIT_LOG="rollback_audit.log"
echo "{\"action\":\"rollback\",\"timestamp\":\"$TIMESTAMP\",\"reason\":\"$ROLLBACK_REASON\",\"operator\":\"$(whoami)\"}" >> "$AUDIT_LOG"
echo "回滚审计已记录到 $AUDIT_LOG"
