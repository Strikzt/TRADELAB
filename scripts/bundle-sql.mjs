// Une las migraciones en un archivo por fase para pegar en el SQL Editor de Supabase.
//   npm run db:bundle
//
// Cada fase incluye solo sus migraciones: en un proyecto que ya tiene aplicada
// la fase anterior, se pega únicamente el archivo de la fase nueva.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const dir = join(import.meta.dirname, "..", "supabase", "migrations");
const outDir = join(import.meta.dirname, "..", "supabase", "setup");

// Primera migración de cada fase (en orden)
const PHASES = [
  { file: "fase-1.sql", from: "20261210000100", title: "Instalación de la base de datos", note: "Se ejecuta una sola vez, en un proyecto nuevo." },
  { file: "fase-2.sql", from: "20261211000100", title: "Fase 2: journal (motor de cálculo)", note: "Se ejecuta una sola vez, después de fase-1.sql." },
  { file: "fase-2b-sesiones.sql", from: "20261211000200", title: "Fase 2b: sesiones editables", note: "Se ejecuta una sola vez, después de fase-2.sql." },
];

const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
mkdirSync(outDir, { recursive: true });

// instalar.sql: todas las migraciones juntas, para un proyecto de Supabase nuevo
const ALL = { file: "instalar.sql", title: "Instalación completa (todas las fases)", note: "Solo en un proyecto nuevo y vacío. Si ya aplicaste archivos fase-N, usá los que falten." };

[...PHASES, ALL].forEach((phase, i) => {
  const next = PHASES[i + 1];
  const own = phase === ALL ? files : files.filter((f) => f >= phase.from && (!next || f < next.from));
  if (!own.length) return;

  const header = `-- =============================================================================
-- TRADELAB · ${phase.title} (generado con npm run db:bundle)
-- Pegar TODO este archivo en Supabase → SQL Editor → New query → Run.
-- ${phase.note}
-- Incluye: ${own.join(", ")}
-- =============================================================================

begin;

`;
  const body = own.map((f) => `-- >>> ${f}\n${readFileSync(join(dir, f), "utf8").trim()}\n`).join("\n");
  const out = join(outDir, phase.file);
  writeFileSync(out, `${header}${body}\ncommit;\n`);
  console.log(`Escrito ${out} (${own.length} migraciones)`);
});
