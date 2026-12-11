# TRADELAB

Journal privado de trading de futuros para un grupo de 5–10 traders. Multiusuario: todos ven
todo; cada uno edita lo suyo; los admins editan todo. UI en español rioplatense (voseo).

Documento de diseño completo: `docs/ARQUITECTURA.md` (esquema, reglas de cálculo, decisiones,
pendientes). Leelo antes de tocar el esquema o los cálculos. Los requerimientos originales del
grupo están en `docs/REQUERIMIENTOS.md`; si difieren, manda ARQUITECTURA.md.

@AGENTS.md

## Stack

Next.js 16 (App Router, Cache Components, `proxy.ts`), React 19, TypeScript, Tailwind 4,
Supabase (Postgres + Auth + Storage), zod, vitest. Deploy en Netlify.

## Comandos

```bash
npm run dev         # desarrollo (necesita .env.local, ver .env.example)
npm run check       # tipos + lint + todos los tests
npm run test:db     # migraciones + RLS sobre PostgreSQL 17 embebido
npm run build
```

## Estado

Avance detallado y qué archivos SQL ya se aplicaron en Supabase: `docs/PROGRESO.md`.

- [x] Fase 1: fundación (auth, roles, perfil, cuentas, usuarios, esquema + RLS, navegación)
- [x] Fase 2: journal (motor de cálculo en SQL + espejo TS con decimal.js, ejecuciones parciales,
      tabla, ficha, capturas, edición de instrumentos y comisiones por cuenta). En un proyecto
      que ya tiene la Fase 1, pegar `supabase/setup/fase-2.sql` y `fase-2b-sesiones.sql`. Las operaciones se guardan
      solo con el RPC `save_trade`: los campos derivados no se pueden escribir desde la app.
- [ ] Fase 3 importaciones · 4 dashboard · 5 portafolio de acciones/cripto (el grupo ve solo %)
      · 6 comunidad · 7 backtesting · 8 analista IA · 9 publicación. Ver docs/ARQUITECTURA.md

## Reglas del proyecto

- **La base es la fuente de verdad.** Toda tabla nueva lleva RLS. Lectura: `is_active_member()`.
  Escritura: dueño activo o `is_admin()`. Agregá tests en `tests/db/` para cada política nueva.
- **Cada función SQL nueva**: Supabase la expone por RPC a `anon`/`authenticated` por defecto.
  Revocala (`revoke execute on function … from public, anon, authenticated`) salvo que deba
  ser invocable, y en ese caso otorgala explícitamente a `authenticated`.
- **Migraciones**: nunca editar una ya aplicada en producción; crear una nueva en
  `supabase/migrations/` con timestamp. Después regenerar `supabase/setup/` con `npm run db:bundle`.
- **Dinero**: `numeric` en Postgres; en TS, strings o `decimal.js`. Nunca `number` para cálculos.
  `formatMoney` es solo presentación.
- **Horas**: `timestamptz` en UTC. Mostrar en la zona del perfil del usuario. Sesiones de
  mercado en hora de Nueva York.
- **Sin datos ficticios** en la app. Estados vacíos que digan qué hacer.
- **Cache Components**: cualquier componente que lea cookies/sesión va dentro de `<Suspense>`.
  Acceso a datos: `requireMember()` / `requireAdmin()` de `src/lib/auth/session.ts`.
- **Server Actions** devuelven `ActionResult` (`src/lib/actions.ts`), validan con zod y
  revalidan con `revalidatePath("/", "layout")`.
- **Borrados**: siempre con `ConfirmAction`. Usuarios y cuentas con operaciones no se borran:
  se desactivan / archivan.

## Diseño

- El color es dato: interfaz en grafito/tiza; verde (`profit`), rojo (`loss`) y ámbar
  (`caution`) solo cuando significan algo.
- Una familia tipográfica (Archivo variable); el ancho marca jerarquía: `wdth-expanded`
  (marca), `wdth-wide` (títulos), normal (UI), `wdth-condensed` (tablas densas). Cifras con `num`.
- Tokens en `src/app/globals.css`. Componentes base en `src/components/ui`.
