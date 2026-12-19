#!/bin/bash
# scripts/selfTest.sh —— 自测一键执行脚本（V-01~V-12）

set -e
DIR="$(dirname "$0")/selfTest"
PASS=0
FAIL=0

echo "=== 校园帮腾讯云后端自测 ==="

for v in v01_health v02_auth v03_forum v04_commission v05_goods v06_permission v07_seed v08_dualmode v09_admin v10_security v11_offline v12_goods_trade; do
  FILE="$DIR/${v}.js"
  if [ ! -f "$FILE" ]; then
    echo "· $v 跳过（脚本未创建）"
    continue
  fi
  if node "$FILE"; then
    PASS=$((PASS + 1))
  else
    FAIL=$((FAIL + 1))
  fi
done

echo ""
echo "=== 自测结果：通过 $PASS  失败 $FAIL ==="
if [ "$FAIL" -gt 0 ]; then exit 1; fi
exit 0