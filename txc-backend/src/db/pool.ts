// db/pool.ts —— PostgreSQL 连接池与事务辅助
// 连接串仅服务端可见；withTx 内异常自动 ROLLBACK

import pg from "pg";
import { loadConfig } from "../config/loader.js";

const { Pool } = pg;

let pool: pg.Pool | null = null;

export function getPool(): pg.Pool {
  if (pool) return pool;
  const config = loadConfig();
  pool = new Pool({
    connectionString: config.databaseUrl,
    min: 2,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });
  pool.on("error", (err) => {
    console.error("[pool] 连接池异常", err.message);
  });
  return pool;
}

export interface TxClient extends pg.PoolClient {}

export async function withTx<T>(fn: (client: TxClient) => Promise<T>): Promise<T> {
  const client = (await getPool().connect()) as TxClient;
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<pg.QueryResult<T>> {
  return getPool().query<T>(text, params);
}


export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}