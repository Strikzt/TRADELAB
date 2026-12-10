import type { Metadata } from "next";
import { Suspense } from "react";
import { requireMember } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Badge, PageSkeleton, Panel, PanelHeader } from "@/components/ui/misc";
import { formatMoney, formatSpec } from "@/lib/format";
import { formatTimeIn, todayIn, zonedToUtc } from "@/lib/time";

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
  const noCommission = (instruments ?? []).filter((i) => Number(i.default_commission_per_side) === 0).length;

  return (
    <div className="flex flex-col gap-6">
      <Panel className="overflow-hidden">
        <PanelHeader
          title="Especificaciones de contratos"
          description="P&L bruto = diferencia de precio × multiplicador × contratos. El valor del tick se deriva siempre de tick × multiplicador."
        />
        {noCommission > 0 && (
          <p className="border-b border-line bg-caution-soft px-4 py-2.5 text-sm text-caution">
            {noCommission === instruments?.length ? "Ningún instrumento tiene" : `${noCommission} instrumentos no tienen`}{" "}
            comisión configurada: el P&amp;L neto va a ser igual al bruto hasta que se cargue. La edición de instrumentos y
            las comisiones por cuenta llegan con el journal (Fase 2).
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
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(instruments ?? []).map((i) => (
                <tr key={i.id} className="hover:bg-hover/60">
                  <td className="px-4 py-2.5">
                    <span className="wdth-wide font-semibold">{i.symbol}</span>
                    {i.is_micro && <Badge tone="outline" className="ml-2">Micro</Badge>}
                  </td>
                  <td className="px-4 py-2.5 text-muted">{i.name}</td>
                  <td className="px-4 py-2.5 text-muted">{i.exchange}</td>
                  <td className="px-4 py-2.5 text-right num">{formatSpec(i.tick_size)}</td>
                  <td className="px-4 py-2.5 text-right num">{formatMoney(i.point_value)}</td>
                  <td className="px-4 py-2.5 text-right num">{formatMoney(i.tick_value)}</td>
                  <td className="px-4 py-2.5 text-right num text-muted">
                    {Number(i.default_commission_per_side) === 0 ? "—" : formatMoney(i.default_commission_per_side)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <PanelHeader
          title="Sesiones de trading"
          description={`Definidas en hora de Nueva York, así el horario de verano de EE.UU. no corre las estadísticas. La última columna muestra hoy en tu zona (${me.timezone.replace(/_/g, " ")}).`}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left">
            <thead className="border-b border-line text-sm text-faint">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-normal">Sesión</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Nueva York</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Tu hora hoy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(sessions ?? []).map((s) => {
                const day = todayIn(s.timezone);
                const start = formatTimeIn(zonedToUtc(day, s.start_time.slice(0, 5), s.timezone), me.timezone);
                const end = formatTimeIn(zonedToUtc(day, s.end_time.slice(0, 5), s.timezone), me.timezone);
                return (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-2">
                        <span className="size-2 rounded-full" style={{ background: s.color ?? "#5d6673" }} aria-hidden="true" />
                        {s.name}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right num">
                      {s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-muted num">
                      {start}–{end}
                    </td>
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
