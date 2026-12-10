// Une las migraciones en un solo archivo para pegar en el SQL Editor de Supabase.
//   npm run db:bundle
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const dir = join(import.meta.dirname, "..", "supabase", "migrations");
const out = join(import.meta.dirname, "..", "supabase", "setup", "fase-1.sql");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

const header = `-- =============================================================================
-- TRADELAB · Instalación de la base de datos (generado con npm run db:bundle)
-- Pegar TODO este archivo en Supabase → SQL Editor → New query → Run.
-- Se ejecuta una sola vez, en un proyecto nuevo.
-- Incluye: ${files.join(", ")}
-- =============================================================================

begin;

`;

const body = files
  .map((f) => `-- >>> ${f}\n${readFileSync(join(dir, f), "utf8").trim()}\n`)
  .join("\n");

mkdirSync(join(out, ".."), { recursive: true });
writeFileSync(out, `${header}${body}\ncommit;\n`);
console.log(`Escrito ${out} (${files.length} migraciones)`);
