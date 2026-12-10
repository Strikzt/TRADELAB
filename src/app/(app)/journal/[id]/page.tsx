import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import Decimal from "decimal.js";
import { ArrowLeft, Pencil } from "lucide-react";
import { requireMember } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { loadCatalog } from "@/lib/journal/catalog";
import { loadTrade } from "@/lib/journal/trade";
import { calculateTrade, entrySide } from "@/lib/journal/engine";
import { Avatar, Badge, PageSkeleton, Panel, PanelHeader } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button-link";
import { DeleteTradeButton } from "@/components/journal/delete-trade";
import { TradeImages } from "@/components/journal/trade-images";
import {
  DIRECTION_LABEL,
  EMOTION_LABEL,
  OUTCOME_LABEL,
  OUTCOME_TONE,
  PSYCHOLOGY_QUESTIONS,
  REVIEW_TEXTS,
  formatDuration,
  formatPnl,
  formatPrice,
  formatR,
  pnlClass,
} from "@/lib/journal/labels";
import { formatDate, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { CommissionSource } from "@/lib/types/database";

export const metadata: Metadata = { title: "Operación" };

const COMMISSION_SOURCE: Record<CommissionSource, string> = {
  fill: "broker",
  account: "cuenta",
  instrument: "instrumento",
};

export default function TradePage(props: PageProps<"/journal/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton rows={8} />}>
      <Trade params={props.params} />
    </Suspense>
  );
}

async function Trade({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMember();
  const { id } = await params;
  const detail = await loadTrade(id);
  if (!detail) notFound();
  const { trade: t, executions, review, tagIds, images } = detail;
  const catalog = await loadCatalog();

  const trader = catalog.members.find((m) => m.id === t.user_id);
  const instrument = catalog.instruments.find((i) => i.id === t.instrument_id);
  const account = catalog.accounts.find((a) => a.id === t.account_id);
  const strategy = catalog.strategies.find((s) => s.id === t.strategy_id);
  const setup = catalog.setups.find((s) => s.id === t.setup_id);
  const session = catalog.sessions.find((s) => s.id === t.session_id);
  const tags = catalog.tags.filter((tag) => tagIds.includes(tag.id));
  const canWrite = t.user_id === me.id || me.role === "admin";
  const tz = me.timezone;

  // P&L por ejecución: espejo TS con las comisiones ya guardadas por la base
  const perExecution = instrument
    ? calculateTrade({
        direction: t.direction,
        tickSize: instrument.tick_size,
        pointValue: instrument.point_value,
        executions: executions.map((x) => ({
          side: x.side,
          quantity: x.quantity,
          price: x.price,
          executedAt: x.executed_at,
          commission: x.commission,
          fees: x.fees,
        })),
      }).executions
    : [];

  const supabase = await createClient();
  const { data: signed } = images.length
    ? await supabase.storage.from("trade-images").createSignedUrls(images.map((i) => i.storage_path), 3600)
    : { data: [] };
  const urls = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  const label = `${instrument?.symbol ?? "Operación"} ${DIRECTION_LABEL[t.direction].toLowerCase()}`;
  const costs = new Decimal(t.commissions).plus(t.fees);
  const answered = review
    ? PSYCHOLOGY_QUESTIONS.filter((q) => review[q.key] !== null).length +
      [review.emotion_before, review.emotion_during, review.emotion_after, review.confidence].filter((v) => v !== null).length
    : 0;
  const texts = review ? REVIEW_TEXTS.filter((x) => review[x.key]) : [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <ButtonLink href="/journal" variant="ghost" size="sm" className="-ml-2.5">
          <ArrowLeft className="size-4" aria-hidden="true" /> Journal
        </ButtonLink>
      </div>
      <header className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="wdth-wide text-2xl font-[650] tracking-[-0.015em]">
              {instrument?.symbol}
              {t.contract_code && <span className="text-faint"> {t.contract_code}</span>}
            </h1>
            <Badge tone="outline">{DIRECTION_LABEL[t.direction]}</Badge>
            {t.outcome ? <Badge tone={OUTCOME_TONE[t.outcome]}>{OUTCOME_LABEL[t.outcome]}</Badge> : <Badge tone="caution">Abierta</Badge>}
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-muted">
            <Avatar name={trader?.full_name ?? "?"} path={trader?.avatar_path} size={22} />
            <span className="text-chalk">{trader?.full_name}</span>
            <span aria-hidden="true">·</span>
            <span>{account?.name}</span>
            <span aria-hidden="true">·</span>
            <span>{t.trading_day ? formatDate(`${t.trading_day}T12:00:00Z`, "UTC") : "—"}</span>
          </p>
        </div>
        {canWrite && (
          <div className="flex shrink-0 gap-2">
            <ButtonLink href={`/journal/${t.id}/editar`}>
              <Pencil className="size-4" aria-hidden="true" /> Editar
            </ButtonLink>
            <DeleteTradeButton id={t.id} label={`esta operación de ${label}`} />
          </div>
        )}
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-line sm:grid-cols-4">
              <Kpi label={t.status === "open" ? "Neto realizado" : "P&L neto"} value={formatPnl(t.net_pnl)} className={pnlClass(t.net_pnl)} big />
              <Kpi label="R múltiple" value={formatR(t.r_multiple)} className={pnlClass(t.r_multiple)} big />
              <Kpi label="Bruto" value={formatPnl(t.gross_pnl)} className={pnlClass(t.gross_pnl)} />
              <Kpi label="Comisiones + fees" value={costs.isZero() ? "—" : formatPnl(costs.neg().toString())} />
            </div>
          </Panel>

          <Panel className="overflow-hidden">
            <PanelHeader title="Ejecuciones" description={`Horas en tu zona (${tz.replace(/_/g, " ")}). P&L de cada salida por costo promedio.`} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-line text-faint">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-normal">Fill</th>
                    <th scope="col" className="px-4 py-2.5 font-normal">Hora</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-normal">Contratos</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-normal">Precio</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-normal">Comisión</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-normal">Fees</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-normal">P&amp;L bruto</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-normal">Posición</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {executions.map((x, i) => {
                    const p = perExecution[i];
                    const isEntry = x.side === entrySide(t.direction);
                    return (
                      <tr key={x.id}>
                        <td className="px-4 py-2.5">
                          {x.side === "buy" ? "Compra" : "Venta"}
                          <span className="ml-2 text-2xs text-faint">{isEntry ? "entrada" : "salida"}</span>
                        </td>
                        <td className="px-4 py-2.5 text-muted num">{formatDateTime(x.executed_at, tz)}</td>
                        <td className="px-4 py-2.5 text-right num">{x.quantity}</td>
                        <td className="px-4 py-2.5 text-right num">{formatPrice(x.price, 8)}</td>
                        <td className="px-4 py-2.5 text-right num text-muted">
                          {formatPrice(x.commission, 2)}
                          <span className="ml-1 text-2xs text-faint">{COMMISSION_SOURCE[x.commission_source]}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right num text-muted">{new Decimal(x.fees).isZero() ? "—" : formatPrice(x.fees, 2)}</td>
                        <td className={cn("px-4 py-2.5 text-right num", pnlClass(p?.realizedPnl))}>{p?.realizedPnl ? formatPnl(p.realizedPnl) : "—"}</td>
                        <td className="px-4 py-2.5 text-right num text-muted">{p?.positionAfter ?? "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Psicología" />
            {answered === 0 ? (
              <p className="px-4 py-4 text-sm text-muted">Sin responder.</p>
            ) : (
              <dl className="grid gap-x-6 gap-y-3 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <Item label="Antes de operar" value={review?.emotion_before ? EMOTION_LABEL[review.emotion_before] : null} />
                <Item label="Durante" value={review?.emotion_during ? EMOTION_LABEL[review.emotion_during] : null} />
                <Item label="Después" value={review?.emotion_after ? EMOTION_LABEL[review.emotion_after] : null} />
                <Item label="Confianza" value={review?.confidence ? `${review.confidence}/10` : null} />
                {PSYCHOLOGY_QUESTIONS.map((q) => (
                  <Item key={q.key} label={q.label} value={review?.[q.key] === true ? "Sí" : review?.[q.key] === false ? "No" : null} />
                ))}
              </dl>
            )}
          </Panel>

          <Panel>
            <PanelHeader title="Review" />
            {texts.length === 0 ? (
              <p className="px-4 py-4 text-sm text-muted">Sin review todavía.{canWrite && " Completalo desde Editar."}</p>
            ) : (
              <div className="flex flex-col divide-y divide-line">
                {texts.map((x) => (
                  <div key={x.key} className="px-4 py-3">
                    <h3 className="text-sm text-faint">{x.label}</h3>
                    <p className="mt-1 whitespace-pre-line">{review![x.key]}</p>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel>
            <PanelHeader title="Capturas" />
            <TradeImages
              tradeId={t.id}
              ownerId={t.user_id}
              canWrite={canWrite}
              images={images.map((img) => ({ id: img.id, url: urls.get(img.storage_path) ?? null, caption: img.caption }))}
            />
          </Panel>
        </div>

        <aside className="flex flex-col gap-6 lg:self-start">
          <Panel>
            <PanelHeader title="Detalle" />
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 text-sm">
              <Item label="Prom. entrada" value={formatPrice(t.avg_entry_price)} num />
              <Item label="Prom. salida" value={formatPrice(t.avg_exit_price)} num />
              <Item label="Contratos" value={`${t.entry_qty} (máx. ${t.max_position})`} num />
              <Item label="Duración" value={formatDuration(t.duration_seconds)} num />
              <Item label="Puntos" value={formatPrice(t.points, 2)} num />
              <Item label="Ticks" value={formatPrice(t.ticks, 1)} num />
              <Item label="Stop loss" value={formatPrice(t.planned_stop)} num />
              <Item label="Take profit" value={formatPrice(t.planned_target)} num />
              <Item label="Riesgo" value={t.risk_amount ? formatPnl(t.risk_amount).replace("+", "") : null} num />
              <Item label="Slippage" value={t.slippage ? formatPnl(t.slippage) : null} num />
              <Item label="Apertura" value={t.opened_at ? formatDateTime(t.opened_at, tz) : null} num />
              <Item label="Cierre" value={t.closed_at ? formatDateTime(t.closed_at, tz) : null} num />
              <Item label="Sesión" value={session ? `${session.name}${t.session_is_manual ? "" : " (auto)"}` : null} />
              <Item label="Timeframe" value={t.timeframe} />
              <Item label="Estrategia" value={strategy?.name} />
              <Item label="Setup" value={setup?.name} />
              <Item label="Origen" value={t.source === "manual" ? "Carga manual" : t.source === "import" ? "Importación" : "API"} />
            </dl>
          </Panel>
          <Panel>
            <PanelHeader title="Etiquetas" />
            {tags.length === 0 ? (
              <p className="px-4 py-4 text-sm text-muted">Sin etiquetas.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5 p-4">
                {tags.map((tag) => (
                  <Badge key={tag.id} tone={tag.kind === "mistake" ? "loss" : "outline"}>
                    {tag.name}
                  </Badge>
                ))}
              </div>
            )}
          </Panel>
        </aside>
      </div>
    </div>
  );
}

function Kpi({ label, value, className, big }: { label: string; value: ReactNode; className?: string; big?: boolean }) {
  return (
    <div className="flex flex-col gap-1 bg-panel px-4 py-3.5">
      <span className="text-sm text-faint">{label}</span>
      <span className={cn("num font-semibold", big ? "wdth-wide text-xl" : "text-lg", className)}>{value}</span>
    </div>
  );
}

function Item({ label, value, num }: { label: string; value: ReactNode; num?: boolean }) {
  return (
    <div className="flex flex-col">
      <dt className="text-faint">{label}</dt>
      <dd className={cn(num && "num", value === null || value === undefined || value === "" || value === "—" ? "text-faint" : "")}>
        {value === null || value === undefined || value === "" ? "—" : value}
      </dd>
    </div>
  );
}
