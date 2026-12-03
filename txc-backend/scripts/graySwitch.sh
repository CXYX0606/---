#!/bin/bash
# scripts/graySwitch.sh —— 灰度切换脚本
# 修改 feature_flags.gray_ratio 值（运行时生效），支持阶梯切换

set -e

RATIO="${1:-0}"
VALID_REGEX='^[0-9]+$'

if ! [[ "$RATIO" =~ $VALID_REGEX ]] || [ "$RATIO" -lt 0 ] || [ "$RATIO" -gt 100 ]; then
  echo "用法: $0 <0-100>"
  echo "  0   = 全走 Supabase"
  echo "  100 = 全走腾讯云"
  echo "  50  = 约半数走腾讯云"
  exit 1
fi

echo "=== 灰度切换：gray_ratio = $RATIO% ==="

# 通过 psql 修改 feature_flags（需 DATABASE_URL 环境变量）
psql "$DATABASE_URL" -c \
  "INSERT INTO feature_flags (key, value, description) VALUES ('gray_ratio', '{\"ratio\":$RATIO}'::jsonb, '灰度分流比例') ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now();"

# 记录审计
psql "$DATABASE_URL" -c \
  "INSERT INTO audit_logs (action, detail) VALUES ('gray_switch', '灰度切换至 ${RATIO}%');"

echo "gray_ratio 已更新为 $RATIO%"
echo "审计已记录"