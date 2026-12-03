#!/bin/bash
# scripts/migrate.sh —— 迁移与种子一键执行脚本

set -e

echo "=== 校园帮腾讯云后端迁移 ==="

# 1. 执行数据库迁移
echo "[1/2] 执行数据库迁移..."
npx tsx migrations/runner.ts

# 2. 执行种子初始化
echo "[2/2] 执行种子初始化..."
npx tsx seeds/run.ts

echo "=== 迁移与种子初始化完成 ==="