import type { Metadata } from "next";
import { Suspense } from "react";
import { requireMember } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Badge, PageSkeleton, Panel, PanelHeader } from "@/components/ui/misc";
import { formatMoney, formatSpec } from "@/lib/format";
import { formatTimeIn, todayIn, zonedToUtc } from "@/lib/time";
import Decimal from "decimal.js";
import { Pencil } from "lucide-react";
import { InstrumentDialog } from "@/components/settings/instrument-form";
import { SessionDialog } from "@/components/settings/session-form";
import { ConfirmAction } from "@/components/ui/action";
import { Trash2 } from "lucide-react";
import { deleteSession } from "./actions";

export const metadata: Metadata = { title: "Instrumentos" };

export default function InstrumentsPage() {
  return (
    <Suspense fallback={<PageSkeleton rows={6} />}>
      <Instruments />
    </Suspense>
  );
}

async function Instruments() {
  const me = await requireMember();
  const supabase = await createClient();
  const [{ data: instruments, error }, { data: sessions }] = await Promise.all([
    supabase.from("instruments").select("*").order("asset_class").order("symbol"),
    supabase.from("trading_sessions").select("*").order("sort_order"),
  ]);

  if (error) return <p className="text-loss">No se pudieron cargar los instrumentos. Recargá la página.</p>;
  const isAdmin = me.role === "admin";
  const noCommission = (instruments ?? []).filter((i) => new Decimal(i.default_commission_per_side).isZero()).length;

  // Cuántas operaciones usa cada instrumento (para avisar antes de cambiar tick o multiplicador)
  const tradeCounts = new Map<string, number>();
  if (isAdmin) {
    const counts = await Promise.all(
      (instruments ?? []).map((i) =>
        supabase.from("trades").select("id", { count: "exact", head: true }).eq("instrument_id", i.id),
      ),
    );
    (instruments ?? []).forEach((i, idx) => tradeCounts.set(i.id, counts[idx]?.count ?? 0));
  }
  const plain = (v: string) => new Decimal(v).toString();

  return (
    <div className="flex flex-col gap-6">
      <Panel className="overflow-hidden">
        <PanelHeader
          title="Especificaciones de contratos"
          description="P&L bruto = diferencia de precio × multiplicador × contratos. El valor del tick se deriva siempre de tick × multiplicador."
          actions={isAdmin ? <InstrumentDialog /> : undefined}
        />
        {noCommission > 0 && (
          <p className="border-b border-line bg-caution-soft px-4 py-2.5 text-sm text-caution">
            {noCommission === instruments?.length ? "Ningún instrumento tiene" : `${noCommission} instrumentos no tienen`}{" "}
            comisión por defecto: el P&amp;L neto va a ser igual al bruto salvo que la cuenta tenga su propia comisión
            (Configuración → Cuentas → Comisiones).{isAdmin ? "" : " Los admins editan los instrumentos."}
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead className="border-b border-line text-sm text-faint">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-normal">Símbolo</th>
                <th scope="col" className="px-4 py-2.5 font-normal">Contrato</th>
                <th scope="col" className="px-4 py-2.5 font-normal">Exchange</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Tick</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">USD por punto</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">USD por tick</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Comisión por lado</th>
                {isAdmin && <th scope="col" className="px-4 py-2.5"><span className="sr-only">Editar</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(instruments ?? []).map((i) => (
                <tr key={i.id} className={i.is_active ? "hover:bg-hover/60" : "text-muted"}>
                  <td className="px-4 py-2.5">
                    <span className="wdth-wide font-semibold">{i.symbol}</span>
                    {i.is_micro && <Badge tone="outline" className="ml-2">Micro</Badge>}
                    {!i.is_active && <Badge className="ml-2">Inactivo</Badge>}
                  </td>
                  <td className="px-4 py-2.5 text-muted">{i.name}</td>
                  <td className="px-4 py-2.5 text-muted">{i.exchange}</td>
                  <td className="px-4 py-2.5 text-right num">{formatSpec(i.tick_size)}</td>
                  <td className="px-4 py-2.5 text-right num">{formatMoney(i.point_value)}</td>
                  <td className="px-4 py-2.5 text-right num">{formatMoney(i.tick_value)}</td>
                  <td className="px-4 py-2.5 text-right num text-muted">
                    {new Decimal(i.default_commission_per_side).isZero() ? "—" : formatMoney(i.default_commission_per_side)}
                  </td>
                  {isAdmin && (
                    <td className="px-2 py-1.5 text-right">
                      <InstrumentDialog
                        triggerLabel={`Editar ${i.symbol}`}
                        trigger={<Pencil className="size-4" aria-hidden="true" />}
                        trades={tradeCounts.get(i.id) ?? 0}
                        initial={{
                          id: i.id,
                          symbol: i.symbol,
                          name: i.name,
                          exchange: i.exchange,
                          asset_class: i.asset_class,
                          tick_size: plain(i.tick_size),
                          point_value: plain(i.point_value),
                          default_commission_per_side: plain(i.default_commission_per_side),
                          is_micro: i.is_micro,
                          is_active: i.is_active,
                        }}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <PanelHeader
          title="Sesiones de trading"
          description={`Definidas en hora de Nueva York, así el horario de verano de EE.UU. no corre las estadísticas. La última columna muestra hoy en tu zona (${me.timezone.replace(/_/g, " ")}).${isAdmin ? " Al editarlas, las operaciones con sesión automática se reasignan solas." : ""}`}
          actions={isAdmin ? <SessionDialog /> : undefined}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left">
            <thead className="border-b border-line text-sm text-faint">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-normal">Sesión</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Nueva York</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Tu hora hoy</th>
                {isAdmin && <th scope="col" className="px-4 py-2.5"><span className="sr-only">Acciones</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(sessions ?? []).map((s) => {
                const day = todayIn(s.timezone);
                const start = formatTimeIn(zonedToUtc(day, s.start_time.slice(0, 5), s.timezone), me.timezone);
                const end = formatTimeIn(zonedToUtc(day, s.end_time.slice(0, 5), s.timezone), me.timezone);
                return (
                  <tr key={s.id} className={s.is_active ? undefined : "text-muted"}>
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-2">
                        <span className="size-2 rounded-full" style={{ background: s.color ?? "#5d6673" }} aria-hidden="true" />
                        {s.name}
                        {!s.is_active && <Badge>Inactiva</Badge>}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right num">
                      {s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-muted num">
                      {start}–{end}
                    </td>
                    {isAdmin && (
                      <td className="px-2 py-1.5">
                        <div className="flex justify-end gap-0.5">
                          <SessionDialog
                            triggerLabel={`Editar ${s.name}`}
                            trigger={<Pencil className="size-4" aria-hidden="true" />}
                            initial={{
                              id: s.id,
                              name: s.name,
                              start_time: s.start_time.slice(0, 5),
                              end_time: s.end_time.slice(0, 5),
                              color: s.color ?? "",
                              sort_order: String(s.sort_order),
                              is_active: s.is_active,
                            }}
                          />
                          <ConfirmAction
                            action={deleteSession}
                            payload={{ id: s.id }}
                            triggerLabel={`Borrar ${s.name}`}
                            trigger={<Trash2 className="size-4" aria-hidden="true" />}
                            title={`¿Borrar la sesión ${s.name}?`}
                            description="Las operaciones con sesión automática se reasignan. Las que la tenían elegida a mano quedan sin sesión. No se puede deshacer: para dejar de usarla sin perder nada, desactivala."
                            confirmLabel="Borrar sesión"
                          />
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
