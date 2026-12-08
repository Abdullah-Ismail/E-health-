import { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";
import { AsyncLocalStorage } from "async_hooks";

// Inside withTransaction(), query() runs on the transaction's connection.
const txStore = new AsyncLocalStorage<PoolClient>();

// One pool per server process. In development Next.js loads this module once per compiled
// route, so without the global every route opened its own pool and Postgres ran out of
// connections ("too many clients") once the app had enough pages.
const globalForPg = globalThis as unknown as { __ehealthPgPool?: Pool };
const pool = globalForPg.__ehealthPgPool ?? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});
globalForPg.__ehealthPgPool = pool;

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  const start = Date.now();
  const tx = txStore.getStore();
  const result = tx ? await tx.query<T>(text, params) : await pool.query<T>(text, params);
  const duration = Date.now() - start;
  if (process.env.NODE_ENV === "development") {
    console.log("query", { text: text.slice(0, 60), duration, rows: result.rowCount });
  }
  return result;
}

export async function getClient() {
  return pool.connect();
}

/** Run fn in one database transaction: every query() inside it commits or rolls back together. */
export async function withTransaction<T>(fn: () => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const out = await txStore.run(client, fn);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export default pool;
