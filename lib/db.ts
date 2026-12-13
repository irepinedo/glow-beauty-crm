import postgres from "postgres";

// One connection pool per server instance. DATABASE_URL is the Supabase
// "Transaction pooler" connection string (port 6543). It is read on the server
// only: nothing in this file is ever sent to the browser.
const url = process.env.DATABASE_URL;

declare global {
  var __sql: ReturnType<typeof postgres> | undefined;
}

export const sql =
  globalThis.__sql ??
  postgres(url ?? "postgres://missing-DATABASE_URL", {
    prepare: false, // required by Supabase's transaction pooler
    max: 5,
    idle_timeout: 20,
    ssl: url && !/localhost|127\.0\.0\.1/.test(url) ? "require" : false,
  });

if (process.env.NODE_ENV !== "production") globalThis.__sql = sql;
