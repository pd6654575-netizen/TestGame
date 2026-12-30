import { Pool } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

type AppDatabase = NodePgDatabase<typeof schema>;

declare global {
  // eslint-disable-next-line no-var
  var __wkPgPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __wkDrizzleDb: AppDatabase | undefined;
}

function getPool(): Pool {
  if (globalThis.__wkPgPool) {
    return globalThis.__wkPgPool;
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured in environment variables.");
  }
  const created = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  if (process.env.NODE_ENV !== "production") {
    globalThis.__wkPgPool = created;
  }
  return created;
}

function getDb(): AppDatabase {
  if (globalThis.__wkDrizzleDb) {
    return globalThis.__wkDrizzleDb;
  }
  const created = drizzle(getPool(), { schema });
  if (process.env.NODE_ENV !== "production") {
    globalThis.__wkDrizzleDb = created;
  }
  return created;
}

// Lazy proxies prevent module-load crashes during `next build` when DB env vars
// are injected only at runtime, while still throwing clearly on real queries.
export const pool = new Proxy({} as Pool, {
  get(_target, prop) {
    const instance = getPool();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export const db = new Proxy({} as AppDatabase, {
  get(_target, prop) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
