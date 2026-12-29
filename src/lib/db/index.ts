import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not configured in environment variables.");
}

declare global {
  // eslint-disable-next-line no-var
  var __wkPgPool: Pool | undefined;
}

export const pool =
  globalThis.__wkPgPool ??
  new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.__wkPgPool = pool;
}

export const db = drizzle(pool, { schema });
