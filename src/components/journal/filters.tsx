"use client";

import Form from "next/form";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { Input, Select } from "@/components/ui/field";
type Option = { id: string; label: string };

/** Filtros del journal tal como viajan en la URL. */
export type JournalFilterValues = {
  trader?: string;
  cuenta?: string;
  instrumento?: string;
  estrategia?: string;
  direccion?: string;
  resultado?: string;
  desde?: string;
  hasta?: string;
  q?: string;
};

/**
 * Filtros del journal como formulario GET: la URL guarda el estado (se puede
 * compartir o recargar) y los datos se filtran en el servidor.
 */
export function JournalFilters({
  values,
  members,
  accounts,
  instruments,
  strategies,
}: {
  values: JournalFilterValues;
  members: Option[];
  accounts: Option[];
  instruments: Option[];
  strategies: Option[];
}) {
  const submit = (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => e.currentTarget.form?.requestSubmit();
  const active = Object.values(values).some(Boolean);

  const select = (name: keyof JournalFilterValues, label: string, options: Option[]) => (
    <Select name={name} aria-label={label} defaultValue={values[name] ?? ""} onChange={submit} className="h-8 w-auto min-w-32 text-sm">
      <option value="">{label}</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </Select>
  );

  return (
    <Form action="/journal" className="flex flex-wrap items-center gap-2" role="search" aria-label="Filtrar operaciones">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" aria-hidden="true" />
        <Input
          type="search"
          name="q"
          defaultValue={values.q ?? ""}
          placeholder="Buscar trader, instrumento, estrategia…"
          aria-label="Buscar"
          className="h-8 w-64 pl-8 text-sm"
        />
      </div>
      {select("trader", "Todos los traders", members)}
      {select("cuenta", "Todas las cuentas", accounts)}
      {select("instrumento", "Instrumento", instruments)}
      {select("estrategia", "Estrategia", strategies)}
      {select("direccion", "Dirección", [
        { id: "long", label: "Long" },
        { id: "short", label: "Short" },
      ])}
      {select("resultado", "Resultado", [
        { id: "win", label: "Win" },
        { id: "loss", label: "Loss" },
        { id: "breakeven", label: "Breakeven" },
        { id: "abierta", label: "Abiertas" },
      ])}
      <label className="flex items-center gap-1.5 text-sm text-muted">
        Desde
        <Input type="date" name="desde" defaultValue={values.desde ?? ""} onChange={submit} className="h-8 w-auto text-sm" />
      </label>
      <label className="flex items-center gap-1.5 text-sm text-muted">
        Hasta
        <Input type="date" name="hasta" defaultValue={values.hasta ?? ""} onChange={submit} className="h-8 w-auto text-sm" />
      </label>
      {active && (
        <Link href="/journal" className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm text-muted hover:bg-hover hover:text-chalk">
          <X className="size-3.5" aria-hidden="true" /> Limpiar
        </Link>
      )}
    </Form>
  );
}
