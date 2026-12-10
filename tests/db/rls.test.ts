/**
 * Tests de la base de datos: corre las migraciones reales sobre un PostgreSQL 17
 * embebido (con un shim mínimo de Supabase) y verifica permisos y triggers.
 *
 *   npm run test:db
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import EmbeddedPostgres from "embedded-postgres";
import { Client } from "pg";
import { mkdtempSync, readdirSync, readFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const MIGRATIONS = join(ROOT, "supabase", "migrations");
const SHIM = join(ROOT, "supabase", "tests", "supabase-shim.sql");

let pg: EmbeddedPostgres;
let db: Client;

const ids = {
  owner: "00000000-0000-4000-8000-000000000001",
  bob: "00000000-0000-4000-8000-000000000002",
  carol: "00000000-0000-4000-8000-000000000003",
  dave: "00000000-0000-4000-8000-000000000004",
};

type Q = (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;

const q: Q = (sql, params) => db.query(sql, params) as never;

/** Ejecuta fn como un usuario autenticado (o anon) dentro de una transacción. */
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

async function profile(id: string) {
  const { rows } = await q("select * from public.profiles where id = $1", [id]);
  return rows[0];
}

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "tradelab-pg-"));
  chmodSync(dir, 0o777);
  const port = 55000 + Math.floor(Math.random() * 5000);
  pg = new EmbeddedPostgres({
    databaseDir: join(dir, "data"),
    user: "postgres",
    password: "postgres",
    port,
    persistent: false,
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  db = pg.getPgClient();
  await db.connect();

  await q(readFileSync(SHIM, "utf8"));
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    await q(readFileSync(join(MIGRATIONS, file), "utf8"));
  }
}, 120_000);

afterAll(async () => {
  await db?.end();
  await pg?.stop();
});

describe("alta de usuarios y aprobación", () => {
  it("el email pre-aprobado como admin queda activo recién al confirmar el email", async () => {
    await q("insert into public.invitations (email, role) values ('owner@tradelab.test', 'admin')");
    await signUp(ids.owner, "owner@tradelab.test", { full_name: "Owner", username: "owner" }, false);

    expect(await profile(ids.owner)).toMatchObject({ status: "pending", role: "member" });

    await q("update auth.users set email_confirmed_at = now() where id = $1", [ids.owner]);
    expect(await profile(ids.owner)).toMatchObject({ status: "active", role: "admin" });
  });

  it("un registro abierto queda pendiente como member", async () => {
    await signUp(ids.bob, "bob@tradelab.test", {
      full_name: "Bob Trader",
      username: "bob",
      timezone: "America/Argentina/Buenos_Aires",
    });
    expect(await profile(ids.bob)).toMatchObject({
      status: "pending",
      role: "member",
      username: "bob",
      timezone: "America/Argentina/Buenos_Aires",
    });
  });

  it("un username repetido recibe un sufijo en vez de romper el registro", async () => {
    await signUp(ids.carol, "carol@tradelab.test", { full_name: "Carol", username: "bob", timezone: "Mars/Base" });
    const carol = await profile(ids.carol);
    expect(carol.username).toMatch(/^bob_\d{4}$/);
    expect(carol.timezone).toBe("America/Montevideo");
  });

  it("un pendiente solo se ve a sí mismo y no lee datos del grupo", async () => {
    const result = await as(ids.bob, async (q) => ({
      profiles: (await q("select id from public.profiles")).rows,
      instruments: (await q("select id from public.instruments")).rows,
    }));
    expect(result.profiles).toEqual([{ id: ids.bob }]);
    expect(result.instruments).toHaveLength(0);
  });

  it("un pendiente no puede auto-aprobarse ni hacerse admin", async () => {
    await expect(
      as(ids.bob, (q) => q("update public.profiles set status = 'active' where id = $1", [ids.bob])),
    ).rejects.toThrow(/Solo un administrador/);
    await expect(
      as(ids.bob, (q) => q("update public.profiles set role = 'admin' where id = $1", [ids.bob])),
    ).rejects.toThrow(/Solo un administrador/);
  });

  it("un pendiente no puede crear cuentas", async () => {
    await expect(
      as(ids.bob, (q) => q("insert into public.trading_accounts (owner_id, name) values ($1, 'Mi cuenta')", [ids.bob])),
    ).rejects.toThrow(/row-level security/);
  });

  it("el admin aprueba y queda registrado quién y cuándo", async () => {
    await as(ids.owner, (q) =>
      q("update public.profiles set status = 'active' where id in ($1, $2)", [ids.bob, ids.carol]),
    );
    const bob = await profile(ids.bob);
    expect(bob.status).toBe("active");
    expect(bob.approved_by).toBe(ids.owner);
    expect(bob.approved_at).not.toBeNull();
  });

  it("un email pre-aprobado por el admin entra activo", async () => {
    await as(ids.owner, (q) =>
      q("insert into public.invitations (email, invited_by) values ('Dave@TradeLab.test', $1)", [ids.owner]),
    );
    await signUp(ids.dave, "dave@tradelab.test", { full_name: "Dave", username: "dave" });
    expect(await profile(ids.dave)).toMatchObject({ status: "active", role: "member" });
    const { rows } = await q("select accepted_by from public.invitations where lower(email) = 'dave@tradelab.test'");
    expect(rows[0].accepted_by).toBe(ids.dave);
  });

  it("un miembro no ve ni gestiona invitaciones", async () => {
    const rows = await as(ids.bob, async (q) => (await q("select * from public.invitations")).rows);
    expect(rows).toHaveLength(0);
  });

  it("las funciones internas no se pueden invocar por RPC", async () => {
    await expect(
      as(ids.bob, (q) => q("select public.apply_invitation($1, 'x@y.z')", [ids.bob])),
    ).rejects.toThrow(/permission denied/);
  });

  it("nunca queda el grupo sin administrador activo", async () => {
    await expect(
      as(ids.owner, (q) => q("update public.profiles set role = 'member' where id = $1", [ids.owner])),
    ).rejects.toThrow(/al menos un administrador/);
  });

  it("un miembro no puede cambiar su email ni la fecha de alta", async () => {
    await expect(
      as(ids.bob, (q) => q("update public.profiles set email = 'otro@x.com' where id = $1", [ids.bob])),
    ).rejects.toThrow(/lo administra el sistema/);
  });

  it("rechaza zonas horarias inválidas", async () => {
    await expect(
      as(ids.bob, (q) => q("update public.profiles set timezone = 'Mars/Base' where id = $1", [ids.bob])),
    ).rejects.toThrow(/Zona horaria inválida/);
  });

  it("un miembro edita su perfil pero no el de otro", async () => {
    await as(ids.bob, (q) => q("update public.profiles set full_name = 'Bob T.' where id = $1", [ids.bob]));
    expect((await profile(ids.bob)).full_name).toBe("Bob T.");

    const res = await as(ids.bob, (q) =>
      q("update public.profiles set full_name = 'Hackeado' where id = $1", [ids.carol]),
    );
    expect(res.rowCount).toBe(0);
  });

  it("anon no lee ninguna tabla", async () => {
    await expect(as(null, (q) => q("select * from public.profiles"))).rejects.toThrow(/permission denied/);
    await expect(as(null, (q) => q("select * from public.trades"))).rejects.toThrow(/permission denied/);
  });
});

describe("cuentas, instrumentos y operaciones", () => {
  let bobAccount: string;
  let nq: string;

  it("tick_value se calcula siempre como tick_size × multiplicador", async () => {
    const { rows } = await q("select symbol, tick_value::text from public.instruments order by symbol");
    const map = Object.fromEntries(rows.map((r) => [r.symbol, Number(r.tick_value)]));
    expect(map).toEqual({
      CL: 10, ES: 12.5, GC: 10, M2K: 0.5, MES: 1.25, MNQ: 0.5, MYM: 0.5, NQ: 5, RTY: 5, YM: 5,
    });
    nq = (await q("select id from public.instruments where symbol = 'NQ'")).rows[0].id as string;
  });

  it("un miembro no puede modificar instrumentos; el admin sí", async () => {
    const res = await as(ids.bob, (q) => q("update public.instruments set point_value = 1 where symbol = 'NQ'"));
    expect(res.rowCount).toBe(0);
    await as(ids.owner, (q) =>
      q("update public.instruments set default_commission_per_side = 0.62 where symbol = 'NQ'"),
    );
  });

  it("un miembro activo crea su cuenta y el grupo la ve", async () => {
    bobAccount = await as(ids.bob, async (q) => {
      const { rows } = await q(
        "insert into public.trading_accounts (owner_id, name, account_type, initial_balance) values ($1, 'Apex 50K', 'prop_evaluation', 50000) returning id",
        [ids.bob],
      );
      return rows[0].id as string;
    });
    const seen = await as(ids.carol, async (q) => (await q("select id from public.trading_accounts")).rows);
    expect(seen).toEqual([{ id: bobAccount }]);
  });

  it("nadie crea cuentas a nombre de otro (salvo admin)", async () => {
    await expect(
      as(ids.carol, (q) => q("insert into public.trading_accounts (owner_id, name) values ($1, 'X')", [ids.bob])),
    ).rejects.toThrow(/row-level security/);
  });

  it("otro miembro no edita ni borra la cuenta; el admin sí la edita", async () => {
    const upd = await as(ids.carol, (q) =>
      q("update public.trading_accounts set name = 'Hack' where id = $1", [bobAccount]),
    );
    expect(upd.rowCount).toBe(0);
    const del = await as(ids.carol, (q) => q("delete from public.trading_accounts where id = $1", [bobAccount]));
    expect(del.rowCount).toBe(0);
    const adm = await as(ids.owner, (q) =>
      q("update public.trading_accounts set notes = 'revisada' where id = $1", [bobAccount]),
    );
    expect(adm.rowCount).toBe(1);
  });

  it("el dueño de una cuenta no se puede cambiar", async () => {
    await expect(
      as(ids.owner, (q) => q("update public.trading_accounts set owner_id = $1 where id = $2", [ids.carol, bobAccount])),
    ).rejects.toThrow(/dueño de una cuenta/);
  });

  it("una operación siempre pertenece al dueño de la cuenta", async () => {
    await expect(
      as(ids.owner, (q) =>
        q(
          "insert into public.trades (user_id, account_id, instrument_id, direction) values ($1, $2, $3, 'long')",
          [ids.carol, bobAccount, nq],
        ),
      ),
    ).rejects.toThrow(/dueño de la cuenta/);
  });

  it("las ejecuciones heredan la cuenta del trade y otro miembro no puede tocarlas", async () => {
    const tradeId = await as(ids.bob, async (q) => {
      const t = await q(
        "insert into public.trades (user_id, account_id, instrument_id, direction) values ($1, $2, $3, 'long') returning id",
        [ids.bob, bobAccount, nq],
      );
      const id = t.rows[0].id as string;
      await q(
        "insert into public.executions (trade_id, account_id, side, quantity, price, executed_at) values ($1, gen_random_uuid(), 'buy', 1, 21000, now())",
        [id],
      );
      return id;
    });
    const { rows } = await q("select account_id from public.executions where trade_id = $1", [tradeId]);
    expect(rows[0].account_id).toBe(bobAccount);

    await expect(
      as(ids.carol, (q) =>
        q("insert into public.executions (trade_id, side, quantity, price, executed_at) values ($1, 'sell', 1, 21050, now())", [tradeId]),
      ),
    ).rejects.toThrow(/row-level security/);
    const del = await as(ids.carol, (q) => q("delete from public.trades where id = $1", [tradeId]));
    expect(del.rowCount).toBe(0);
  });

  it("no se puede borrar un usuario que tiene operaciones", async () => {
    await expect(q("delete from auth.users where id = $1", [ids.bob])).rejects.toThrow(/foreign key/);
  });

  it("un miembro desactivado pierde el acceso a los datos del grupo", async () => {
    await as(ids.owner, (q) => q("update public.profiles set status = 'disabled' where id = $1", [ids.carol]));
    const rows = await as(ids.carol, async (q) => (await q("select id from public.trades")).rows);
    expect(rows).toHaveLength(0);
  });
});

describe("storage", () => {
  it("cada miembro sube avatares solo en su carpeta", async () => {
    await as(ids.bob, (q) =>
      q("insert into storage.objects (bucket_id, name) values ('avatars', $1)", [`${ids.bob}/avatar.png`]),
    );
    await expect(
      as(ids.bob, (q) =>
        q("insert into storage.objects (bucket_id, name) values ('avatars', $1)", [`${ids.dave}/avatar.png`]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("las capturas de operaciones solo las leen miembros activos", async () => {
    await as(ids.bob, (q) =>
      q("insert into storage.objects (bucket_id, name) values ('trade-images', $1)", [`${ids.bob}/t1/a.png`]),
    );
    const carol = await as(ids.carol, async (q) =>
      (await q("select name from storage.objects where bucket_id = 'trade-images'")).rows,
    );
    expect(carol).toHaveLength(0);
    const dave = await as(ids.dave, async (q) =>
      (await q("select name from storage.objects where bucket_id = 'trade-images'")).rows,
    );
    expect(dave).toHaveLength(1);
  });
});
