import "server-only";
import { Pool, types, type PoolClient, type QueryResultRow } from "pg";

types.setTypeParser(20, (v) => { // bigint
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new RangeError("Database integer is too large to represent exactly.");
  return n;
});
types.setTypeParser(1082, (v) => v); // date stays YYYY-MM-DD

const globalForDb = globalThis as unknown as { policyLabPool?: Pool };

function createPool(): Pool {
  const raw = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!raw) throw new Error("DATABASE_URL is not set. See README.md for setup.");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("DATABASE_URL is not a valid connection string. URL-encode special characters in the password.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  // sslmode in the URL would override the explicit ssl setting below.
  url.searchParams.delete("sslmode");
  const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, "\n");
  const pool = new Pool({
    connectionString: url.toString(),
    // Always encrypted off-machine. Supabase signs with its own CA, so the certificate is
    // verified only when DATABASE_CA_CERT is provided (see README).
    ssl: local ? false : ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  pool.on("error", (e) => console.error("Idle database connection failed:", e.message));
  return pool;
}

export function pool(): Pool {
  return (globalForDb.policyLabPool ??= createPool());
}

export type Db = Pick<PoolClient, "query">;

export async function rows<T extends QueryResultRow>(sql: string, params: unknown[] = [], db: Db = pool()): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows;
}

export async function transaction<T>(work: (db: Db) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  let broken: Error | undefined;
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback").catch((err) => { broken = err; });
    throw e;
  } finally {
    client.release(broken);
  }
}
