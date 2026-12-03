// services/walletService.ts —— 钱包受信服务（等价 wallet_apply/freeze/unfreeze/transfer）
// 全部在 withTx 事务内执行，行级锁防死锁，失败 ROLLBACK

import { withTx, TxClient } from "../db/pool.js";
import { ApiError } from "../utils/response.js";

export interface WalletState {
  userId: string;
  balance: number;
  frozen: number;
  version: number;
}

async function loadWalletForUpdate(client: TxClient, userId: string): Promise<WalletState> {
  const result = await client.query<{ balance: number; frozen: number; version: number }>(
    "SELECT balance, frozen, version FROM wallets WHERE user_id = $1 FOR UPDATE",
    [userId],
  );
  if (result.rows.length === 0) throw new ApiError("INTERNAL_ERROR", "WALLET_NOT_FOUND", 500);
  return { userId, ...result.rows[0] };
}

// 记账：balance += delta（delta 可正可负）
export async function walletApply(userId: string, delta: number): Promise<WalletState> {
  return withTx(async (client) => {
    await client.query("SET LOCAL row_security = off");
    const w = await loadWalletForUpdate(client, userId);
    if (w.balance + delta < 0) throw new ApiError("INSUFFICIENT_BALANCE", "余额不足", 409);
    await client.query(
      "UPDATE wallets SET balance = $2, version = $3 WHERE user_id = $1",
      [userId, w.balance + delta, w.version + 1],
    );
    return { ...w, balance: w.balance + delta, version: w.version + 1 };
  });
}

// 冻结：balance -= amount, frozen += amount
export async function walletFreeze(userId: string, amount: number): Promise<WalletState> {
  if (amount <= 0) throw new ApiError("VALIDATION_ERROR", "冻结金额需大于 0", 400);
  return withTx(async (client) => {
    await client.query("SET LOCAL row_security = off");
    const w = await loadWalletForUpdate(client, userId);
    if (w.balance < amount) throw new ApiError("INSUFFICIENT_BALANCE", "余额不足", 409);
    await client.query(
      "UPDATE wallets SET balance = $2, frozen = $3, version = $4 WHERE user_id = $1",
      [userId, w.balance - amount, w.frozen + amount, w.version + 1],
    );
    return { ...w, balance: w.balance - amount, frozen: w.frozen + amount, version: w.version + 1 };
  });
}

// 解冻：frozen -= amount，可选归还 balance
export async function walletUnfreeze(userId: string, amount: number, toBalance = true): Promise<WalletState> {
  if (amount <= 0) throw new ApiError("VALIDATION_ERROR", "解冻金额需大于 0", 400);
  return withTx(async (client) => {
    await client.query("SET LOCAL row_security = off");
    const w = await loadWalletForUpdate(client, userId);
    if (w.frozen < amount) throw new ApiError("INVALID_STATE", "冻结余额不足", 409);
    const newBalance = toBalance ? w.balance + amount : w.balance;
    await client.query(
      "UPDATE wallets SET frozen = $2, balance = $3, version = $4 WHERE user_id = $1",
      [userId, w.frozen - amount, newBalance, w.version + 1],
    );
    return { ...w, frozen: w.frozen - amount, balance: newBalance, version: w.version + 1 };
  });
}

// 双方划转：按 user_id 排序加锁防死锁
export async function walletTransfer(
  fromUser: string,
  toUser: string,
  amount: number,
  orderNo: string,
  type = "闲置购买",
): Promise<{ orderNo: string; type: string; amount: number; fromBalanceAfter: number; toBalanceAfter: number }> {
  if (amount <= 0) throw new ApiError("VALIDATION_ERROR", "划转金额需大于 0", 400);
  if (fromUser === toUser) throw new ApiError("INVALID_STATE", "不能向自己划转", 409);

  return withTx(async (client) => {
    await client.query("SET LOCAL row_security = off");

    // 按用户 ID 排序加锁，避免死锁
    const [first, second] = fromUser < toUser ? [fromUser, toUser] : [toUser, fromUser];
    await client.query("SELECT 1 FROM wallets WHERE user_id = $1 FOR UPDATE", [first]);
    await client.query("SELECT 1 FROM wallets WHERE user_id = $1 FOR UPDATE", [second]);

    const fromWallet = await client.query<{ balance: number }>("SELECT balance FROM wallets WHERE user_id = $1", [fromUser]);
    const toWallet = await client.query<{ balance: number }>("SELECT balance FROM wallets WHERE user_id = $1", [toUser]);
    if (fromWallet.rows.length === 0 || toWallet.rows.length === 0) {
      throw new ApiError("INTERNAL_ERROR", "WALLET_NOT_FOUND", 500);
    }

    const fromBalance = fromWallet.rows[0].balance;
    if (fromBalance < amount) throw new ApiError("INSUFFICIENT_BALANCE", "余额不足", 409);

    const fromAfter = await client.query<{ balance: number }>(
      "UPDATE wallets SET balance = balance - $2, version = version + 1 WHERE user_id = $1 RETURNING balance",
      [fromUser, amount],
    );
    const toAfter = await client.query<{ balance: number }>(
      "UPDATE wallets SET balance = balance + $2, version = version + 1 WHERE user_id = $1 RETURNING balance",
      [toUser, amount],
    );

    // 写交易流水
    await client.query(
      `INSERT INTO transactions (type, from_user, to_user, amount, balance_after, order_no, description)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [type, fromUser, toUser, amount, fromAfter.rows[0].balance, orderNo, `${type} ${orderNo}`],
    );

    return {
      orderNo,
      type,
      amount,
      fromBalanceAfter: fromAfter.rows[0].balance,
      toBalanceAfter: toAfter.rows[0].balance,
    };
  });
}