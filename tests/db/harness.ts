/**
 * Arranque compartido de los tests de base: PostgreSQL 17 embebido con el shim
 * de Supabase y todas las migraciones reales aplicadas en orden.
 */
import EmbeddedPostgres from "embedded-postgres";
import { Client } from "pg";
import { mkdtempSync, readdirSync, readFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const MIGRATIONS = join(ROOT, "supabase", "migrations");
const SHIM = join(ROOT, "supabase", "tests", "supabase-shim.sql");

export type Q = (
  sql: string,
  params?: unknown[],
) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;

export type TestDb = {
  /** Consulta como superusuario (sin RLS). */
  q: Q;
  /** Ejecuta fn como un usuario autenticado (o anon) dentro de una transacción. */
  as: <T>(uid: string | null, fn: (q: Q) => Promise<T>, commit?: boolean) => Promise<T>;
  /** Da de alta un usuario en auth.users (dispara la creación del perfil). */
  signUp: (id: string, email: string, meta: Record<string, unknown>, confirmed?: boolean) => Promise<void>;
  stop: () => Promise<void>;
};

export async function startDb(): Promise<TestDb> {
  const dir = mkdtempSync(join(tmpdir(), "tradelab-pg-"));
  chmodSync(dir, 0o777);
  const port = 55000 + Math.floor(Math.random() * 5000);
  const pg = new EmbeddedPostgres({
    databaseDir: join(dir, "data"),
    user: "postgres",
    password: "postgres",
    port,
    persistent: false,
    // Sin esto, en Windows initdb toma la codificación del sistema (WIN1252) y
    // las migraciones con caracteres UTF-8 fallan.
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  const db: Client = pg.getPgClient();
  await db.connect();

  const q: Q = (sql, params) => db.query(sql, params) as never;

  await q(readFileSync(SHIM, "utf8"));
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    await q(readFileSync(join(MIGRATIONS, file), "utf8"));
  }

  async function as<T>(uid: string | null, fn: (q: Q) => Promise<T>, commit = true): Promise<T> {
    await q("begin");
    try {
      if (uid) {
        await q("set local role authenticated");
        await q("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: uid, role: "authenticated" }),
        ]);
      } else {
        await q("set local role anon");
      }
      const result = await fn(q);
      await q(commit ? "commit" : "rollback");
      return result;
    } catch (error) {
      await q("rollback");
      throw error;
    }
  }

  async function signUp(id: string, email: string, meta: Record<string, unknown>, confirmed = true) {
    await q(
      "insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values ($1, $2, $3, $4)",
      [id, email, JSON.stringify(meta), confirmed ? new Date() : null],
    );
  }

  return {
    q,
    as,
    signUp,
    stop: async () => {
      await db.end();
      await pg.stop();
    },
  };
}
