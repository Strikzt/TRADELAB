"use client";

import { useMemo, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Decimal from "decimal.js";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { buttonClasses } from "@/components/ui/button-styles";
import { Badge, Panel, PanelHeader } from "@/components/ui/misc";
import { createCatalogItem, saveTrade } from "@/app/(app)/journal/actions";
import { calculateTrade, entrySide, type Direction, type Side } from "@/lib/journal/engine";
import {
  EMOTION_LABEL,
  OUTCOME_LABEL,
  OUTCOME_TONE,
  PSYCHOLOGY_QUESTIONS,
  REVIEW_TEXTS,
  TIMEFRAMES,
  formatDuration,
  formatPnl,
  formatPrice,
  formatR,
  pnlClass,
} from "@/lib/journal/labels";
import { EMOTIONS } from "@/lib/validation/trade";
import { zonedToUtc } from "@/lib/time";
import { cn } from "@/lib/cn";
import type { TagKind } from "@/lib/types/database";

// ---------------------------------------------------------------------------
// Tipos del formulario (todo string: los números nunca pasan por float)
// ---------------------------------------------------------------------------

export type ExecutionState = {
  key: string;
  id?: string;
  side: Side;
  quantity: string;
  price: string;
  date: string;
  time: string;
  /** Comisión cobrada por el broker (vacía = automática). */
  commission: string;
  fees: string;
  /** Tarifa por contrato ya guardada en un fill automático (edición). */
  savedRatePerUnit?: string;
};

export type ReviewState = {
  emotion_before: string;
  emotion_during: string;
  emotion_after: string;
  confidence: string;
  followed_plan: string;
  moved_stop: string;
  closed_early: string;
  fomo: string;
  revenge_trade: string;
  entry_reason: string;
  setup_rationale: string;
  exit_reason: string;
  mistakes: string;
  lessons: string;
  notes: string;
};

export type TradeFormState = {
  id?: string;
  account_id: string;
  instrument_id: string;
  direction: Direction;
  contract_code: string;
  strategy_id: string;
  setup_id: string;
  session_id: string;
  timeframe: string;
  planned_stop: string;
  planned_target: string;
  initial_risk: string;
  slippage: string;
  executions: ExecutionState[];
  review: ReviewState;
  tag_ids: string[];
};

export const EMPTY_REVIEW: ReviewState = {
  emotion_before: "",
  emotion_during: "",
  emotion_after: "",
  confidence: "",
  followed_plan: "",
  moved_stop: "",
  closed_early: "",
  fomo: "",
  revenge_trade: "",
  entry_reason: "",
  setup_rationale: "",
  exit_reason: "",
  mistakes: "",
  lessons: "",
  notes: "",
};

export type AccountOption = { id: string; name: string; ownerId: string; ownerName: string };
export type InstrumentOption = {
  id: string;
  symbol: string;
  name: string;
  tickSize: string;
  pointValue: string;
  defaultCommission: string;
};
type Named = { id: string; name: string };
type SetupOption = Named & { strategyId: string | null };
type TagOption = Named & { kind: TagKind };

let keySeq = 0;
export const newKey = () => `x${Date.now().toString(36)}${(keySeq++).toString(36)}`;

const DECIMAL = /^-?\d{1,12}(\.\d{1,8})?$/;
const norm = (s: string) => s.replace(/\s/g, "").replace(/,/g, ".");
const isDecimal = (s: string) => DECIMAL.test(norm(s));

const TAG_KIND_LABEL: Record<TagKind, string> = {
  condition: "Condiciones del setup",
  mistake: "Errores",
  general: "Etiquetas",
};

// ---------------------------------------------------------------------------

export function TradeForm({
  initial,
  timezone,
  accounts,
  instruments,
  commissions,
  strategies: initialStrategies,
  setups: initialSetups,
  sessions,
  tags: initialTags,
  showOwner,
}: {
  initial: TradeFormState;
  timezone: string;
  accounts: AccountOption[];
  instruments: InstrumentOption[];
  commissions: { account_id: string; instrument_id: string; commission_per_side: string }[];
  strategies: Named[];
  setups: SetupOption[];
  sessions: Named[];
  tags: TagOption[];
  /** Admin: mostrar el dueño de cada cuenta. */
  showOwner: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState<TradeFormState>(initial);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [pending, startTransition] = useTransition();
  const [strategies, setStrategies] = useState(initialStrategies);
  const [setups, setSetups] = useState(initialSetups);
  const [tags, setTags] = useState(initialTags);

  const instrument = instruments.find((i) => i.id === state.instrument_id);
  const rate = useMemo(() => {
    const account = commissions.find((c) => c.account_id === state.account_id && c.instrument_id === state.instrument_id);
    return account?.commission_per_side ?? instrument?.defaultCommission ?? "0";
  }, [commissions, state.account_id, state.instrument_id, instrument]);

  const set = <K extends keyof TradeFormState>(key: K, value: TradeFormState[K]) =>
    setState((s) => ({ ...s, [key]: value }));
  const setReview = (key: keyof ReviewState, value: string) =>
    setState((s) => ({ ...s, review: { ...s.review, [key]: value } }));
  const setExec = (key: string, patch: Partial<ExecutionState>) =>
    setState((s) => ({ ...s, executions: s.executions.map((e) => (e.key === key ? { ...e, ...patch } : e)) }));
  const err = (path: string) => errors[path];

  // Al cambiar la dirección, las entradas siguen siendo entradas (se invierte cada lado)
  const changeDirection = (direction: Direction) =>
    setState((s) =>
      s.direction === direction
        ? s
        : {
            ...s,
            direction,
            executions: s.executions.map((e) => ({ ...e, side: e.side === "buy" ? "sell" : "buy" })),
          },
    );

  // ---- Vista previa con el motor TS (la base recalcula al guardar) ---------
  const preview = useMemo(() => {
    if (!instrument) return null;
    const valid = state.executions.filter(
      (e) => /^\d+$/.test(e.quantity) && Number(e.quantity) > 0 && isDecimal(e.price) && Number(norm(e.price)) > 0 && e.date && /^\d{2}:\d{2}/.test(e.time),
    );
    if (!valid.length) return null;
    return {
      validKeys: valid.map((e) => e.key),
      result: calculateTrade({
        direction: state.direction,
        tickSize: instrument.tickSize,
        pointValue: instrument.pointValue,
        plannedStop: isDecimal(state.planned_stop) ? norm(state.planned_stop) : null,
        initialRisk: isDecimal(state.initial_risk) ? norm(state.initial_risk) : null,
        commissionPerSide: rate,
        executions: valid.map((e) => ({
          side: e.side,
          quantity: Number(e.quantity),
          price: norm(e.price),
          executedAt: zonedToUtc(e.date, e.time, timezone).toISOString(),
          commission: isDecimal(e.commission)
            ? norm(e.commission)
            : e.savedRatePerUnit
              ? new Decimal(e.savedRatePerUnit).times(e.quantity).toString()
              : null,
          fees: isDecimal(e.fees) ? norm(e.fees) : null,
        })),
      }),
    };
  }, [state, instrument, rate, timezone]);

  const execPreview = (key: string) => {
    if (!preview) return null;
    const idx = preview.validKeys.indexOf(key);
    return idx >= 0 ? preview.result.executions[idx] : null;
  };

  const openPosition = preview?.result.executions.length
    ? Math.max(0, preview.result.entryQty - preview.result.exitQty)
    : 0;

  const addExecution = (kind: "entry" | "exit") => {
    setState((s) => {
      const last = s.executions.at(-1);
      const entry = entrySide(s.direction);
      const side: Side = kind === "entry" ? entry : entry === "buy" ? "sell" : "buy";
      return {
        ...s,
        executions: [
          ...s.executions,
          {
            key: newKey(),
            side,
            quantity: kind === "exit" && openPosition > 0 ? String(openPosition) : "1",
            price: "",
            date: last?.date ?? "",
            time: last?.time ?? "",
            commission: "",
            fees: "",
          },
        ],
      };
    });
  };

  // ---- Guardar ----------------------------------------------------------------
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (preview?.result.error) {
      toast.error(preview.result.error);
      return;
    }
    startTransition(async () => {
      const result = await saveTrade({
        id: state.id,
        account_id: state.account_id,
        instrument_id: state.instrument_id,
        direction: state.direction,
        contract_code: state.contract_code,
        strategy_id: state.strategy_id,
        setup_id: state.setup_id,
        session_id: state.session_id,
        timeframe: state.timeframe,
        planned_stop: state.planned_stop,
        planned_target: state.planned_target,
        initial_risk: state.initial_risk,
        slippage: state.slippage,
        executions: state.executions.map((x) => ({
          id: x.id,
          side: x.side,
          quantity: x.quantity,
          price: x.price,
          date: x.date,
          time: x.time,
          commission: x.commission,
          fees: x.fees,
        })),
        review: state.review,
        tag_ids: state.tag_ids,
      });
      if (result.ok) {
        toast.success(result.message ?? "Guardado.");
        router.push(`/journal/${result.id}`);
      } else {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
      }
    });
  };

  const visibleSetups = setups.filter((s) => !s.strategyId || s.strategyId === state.strategy_id);
  const owners = [...new Set(accounts.map((a) => a.ownerId))];
  const r = preview?.result;

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]" noValidate>
      <div className="flex min-w-0 flex-col gap-6">
        {/* ---------------- General ---------------- */}
        <Panel>
          <PanelHeader title="Operación" />
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Cuenta" htmlFor="account_id" error={err("account_id")}>
              <Select id="account_id" value={state.account_id} onChange={(e) => set("account_id", e.target.value)} aria-invalid={!!err("account_id")}>
                <option value="">Elegí la cuenta</option>
                {showOwner && owners.length > 1
                  ? owners.map((owner) => (
                      <optgroup key={owner} label={accounts.find((a) => a.ownerId === owner)?.ownerName}>
                        {accounts.filter((a) => a.ownerId === owner).map((a) => (
                          <option key={a.id} value={a.id}>{a.name}</option>
                        ))}
                      </optgroup>
                    ))
                  : accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
              </Select>
            </Field>
            <Field label="Instrumento" htmlFor="instrument_id" error={err("instrument_id")}>
              <Select id="instrument_id" value={state.instrument_id} onChange={(e) => set("instrument_id", e.target.value)} aria-invalid={!!err("instrument_id")}>
                <option value="">Elegí el instrumento</option>
                {instruments.map((i) => (
                  <option key={i.id} value={i.id}>{i.symbol} · {i.name}</option>
                ))}
              </Select>
            </Field>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-sm font-medium text-chalk">Dirección</legend>
              <div className="grid h-9 grid-cols-2 rounded-md border border-line-strong p-0.5">
                {(["long", "short"] as const).map((d) => (
                  <label
                    key={d}
                    className={cn(
                      "flex cursor-pointer items-center justify-center rounded-[5px] text-sm font-medium transition-colors has-[:focus-visible]:ring-1 has-[:focus-visible]:ring-chalk",
                      state.direction === d ? "bg-raised text-chalk" : "text-muted hover:text-chalk",
                    )}
                  >
                    <input type="radio" name="direction" value={d} checked={state.direction === d} onChange={() => changeDirection(d)} className="sr-only" />
                    {d === "long" ? "Long" : "Short"}
                  </label>
                ))}
              </div>
            </fieldset>

            <Field label="Estrategia" htmlFor="strategy_id">
              <div className="flex gap-1.5">
                <Select id="strategy_id" value={state.strategy_id} onChange={(e) => setState((s) => ({ ...s, strategy_id: e.target.value, setup_id: "" }))}>
                  <option value="">Sin estrategia</option>
                  {strategies.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Select>
                <QuickCreate
                  label="Nueva estrategia"
                  onCreate={async (name) => {
                    const res = await createCatalogItem({ kind: "strategy", name });
                    if (res.ok && res.id) {
                      setStrategies((list) => [...list, { id: res.id!, name }].sort((a, b) => a.name.localeCompare(b.name)));
                      setState((s) => ({ ...s, strategy_id: res.id!, setup_id: "" }));
                    }
                    return res;
                  }}
                />
              </div>
            </Field>
            <Field label="Setup" htmlFor="setup_id">
              <div className="flex gap-1.5">
                <Select id="setup_id" value={state.setup_id} onChange={(e) => set("setup_id", e.target.value)}>
                  <option value="">Sin setup</option>
                  {visibleSetups.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Select>
                <QuickCreate
                  label="Nuevo setup"
                  onCreate={async (name) => {
                    const strategyId = state.strategy_id || null;
                    const res = await createCatalogItem({ kind: "setup", name, strategy_id: strategyId });
                    if (res.ok && res.id) {
                      setSetups((list) => [...list, { id: res.id!, name, strategyId }]);
                      set("setup_id", res.id);
                    }
                    return res;
                  }}
                />
              </div>
            </Field>
            <Field label="Sesión" htmlFor="session_id" hint="Automática: según la hora de la primera entrada (hora de NY).">
              <Select id="session_id" value={state.session_id} onChange={(e) => set("session_id", e.target.value)}>
                <option value="">Automática</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Timeframe" htmlFor="timeframe" error={err("timeframe")}>
              <Input id="timeframe" list="timeframes" value={state.timeframe} onChange={(e) => set("timeframe", e.target.value)} placeholder="5m" maxLength={10} />
              <datalist id="timeframes">
                {TIMEFRAMES.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </Field>
            <Field label="Contrato" htmlFor="contract_code" error={err("contract_code")} hint="Opcional, con vencimiento: NQH7.">
              <Input id="contract_code" value={state.contract_code} onChange={(e) => set("contract_code", e.target.value.toUpperCase())} maxLength={12} className="uppercase" />
            </Field>
          </div>
        </Panel>

        {/* ---------------- Ejecuciones ---------------- */}
        <Panel className="overflow-hidden">
          <PanelHeader
            title="Ejecuciones"
            description={`Cada fill por separado: entradas y salidas parciales. Horas en tu zona (${timezone.replace(/_/g, " ")}).`}
          />
          {err("executions")?.length ? <p className="px-4 pt-3 text-sm text-loss" role="alert">{err("executions")![0]}</p> : null}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead className="border-b border-line text-faint">
                <tr>
                  <th scope="col" className="px-3 py-2 font-normal">Lado</th>
                  <th scope="col" className="px-3 py-2 font-normal">Contratos</th>
                  <th scope="col" className="px-3 py-2 font-normal">Precio</th>
                  <th scope="col" className="px-3 py-2 font-normal">Fecha</th>
                  <th scope="col" className="px-3 py-2 font-normal">Hora</th>
                  <th scope="col" className="px-3 py-2 font-normal">Comisión</th>
                  <th scope="col" className="px-3 py-2 font-normal">Fees</th>
                  <th scope="col" className="px-3 py-2 text-right font-normal">P&amp;L bruto</th>
                  <th scope="col" className="px-2 py-2"><span className="sr-only">Quitar</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.executions.map((x, i) => {
                  const p = execPreview(x.key);
                  const isEntry = x.side === entrySide(state.direction);
                  const autoCommission = x.savedRatePerUnit
                    ? new Decimal(x.savedRatePerUnit).times(x.quantity || 0)
                    : new Decimal(rate).times(/^\d+$/.test(x.quantity) ? x.quantity : 0);
                  const e = (f: string) => err(`executions.${i}.${f}`);
                  return (
                    <tr key={x.key} className="align-top">
                      <td className="px-3 py-2">
                        <Select
                          aria-label={`Lado de la ejecución ${i + 1}`}
                          value={x.side}
                          onChange={(ev) => setExec(x.key, { side: ev.target.value as Side })}
                          className="h-8 w-32 text-sm"
                        >
                          <option value="buy">Compra</option>
                          <option value="sell">Venta</option>
                        </Select>
                        <span className={cn("mt-1 block text-2xs", isEntry ? "text-muted" : "text-faint")}>{isEntry ? "Entrada" : "Salida"}</span>
                      </td>
                      <td className="px-3 py-2">
                        <CellInput label={`Contratos de la ejecución ${i + 1}`} error={e("quantity")} value={x.quantity} onChange={(v) => setExec(x.key, { quantity: v.replace(/\D/g, "") })} inputMode="numeric" className="w-20" />
                      </td>
                      <td className="px-3 py-2">
                        <CellInput label={`Precio de la ejecución ${i + 1}`} error={e("price")} value={x.price} onChange={(v) => setExec(x.key, { price: v })} inputMode="decimal" className="w-28" />
                      </td>
                      <td className="px-3 py-2">
                        <CellInput label={`Fecha de la ejecución ${i + 1}`} error={e("date")} value={x.date} onChange={(v) => setExec(x.key, { date: v })} type="date" className="w-36" />
                      </td>
                      <td className="px-3 py-2">
                        <CellInput label={`Hora de la ejecución ${i + 1}`} error={e("time")} value={x.time} onChange={(v) => setExec(x.key, { time: v })} type="time" step={1} className="w-28" />
                      </td>
                      <td className="px-3 py-2">
                        <CellInput
                          label={`Comisión de la ejecución ${i + 1}`}
                          error={e("commission")}
                          value={x.commission}
                          onChange={(v) => setExec(x.key, { commission: v })}
                          inputMode="decimal"
                          placeholder={`auto ${formatPrice(autoCommission.toString(), 2)}`}
                          className="w-24"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <CellInput label={`Fees de la ejecución ${i + 1}`} error={e("fees")} value={x.fees} onChange={(v) => setExec(x.key, { fees: v })} inputMode="decimal" placeholder="0" className="w-20" />
                      </td>
                      <td className={cn("px-3 py-2 pt-3.5 text-right num", pnlClass(p?.realizedPnl))}>
                        {p?.realizedPnl ? formatPnl(p.realizedPnl) : "—"}
                      </td>
                      <td className="px-2 py-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Quitar la ejecución ${i + 1}`}
                          disabled={state.executions.length === 1}
                          onClick={() => set("executions", state.executions.filter((y) => y.key !== x.key))}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
            <Button type="button" size="sm" onClick={() => addExecution("entry")}>
              <Plus className="size-3.5" aria-hidden="true" /> Entrada
            </Button>
            <Button type="button" size="sm" onClick={() => addExecution("exit")}>
              <Plus className="size-3.5" aria-hidden="true" /> Salida
            </Button>
            <p className="text-sm text-muted">
              Comisión vacía = tarifa de la cuenta o del instrumento
              {instrument ? ` (${formatPrice(rate, 4)} por lado y contrato)` : ""}.
            </p>
          </div>
        </Panel>

        {/* ---------------- Plan ---------------- */}
        <Panel>
          <PanelHeader title="Plan y riesgo" description="Sin stop ni riesgo cargado, el R queda vacío: no se inventa." />
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Stop loss" htmlFor="planned_stop" error={err("planned_stop")}>
              <Input id="planned_stop" value={state.planned_stop} onChange={(e) => set("planned_stop", e.target.value)} inputMode="decimal" className="num" />
            </Field>
            <Field label="Take profit" htmlFor="planned_target" error={err("planned_target")}>
              <Input id="planned_target" value={state.planned_target} onChange={(e) => set("planned_target", e.target.value)} inputMode="decimal" className="num" />
            </Field>
            <Field label="Riesgo inicial (USD)" htmlFor="initial_risk" error={err("initial_risk")} hint="Vacío: se calcula con el stop.">
              <Input id="initial_risk" value={state.initial_risk} onChange={(e) => set("initial_risk", e.target.value)} inputMode="decimal" className="num" />
            </Field>
            <Field label="Slippage (USD)" htmlFor="slippage" error={err("slippage")} hint="Informativo: ya está en los precios.">
              <Input id="slippage" value={state.slippage} onChange={(e) => set("slippage", e.target.value)} inputMode="decimal" className="num" />
            </Field>
          </div>
        </Panel>

        {/* ---------------- Psicología ---------------- */}
        <Panel>
          <PanelHeader title="Psicología" description="“Sin responder” no cuenta como “no” en el análisis." />
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
            {(["emotion_before", "emotion_during", "emotion_after"] as const).map((k, i) => (
              <Field key={k} label={["Antes de operar", "Durante", "Después"][i]!} htmlFor={k}>
                <Select id={k} value={state.review[k]} onChange={(e) => setReview(k, e.target.value)}>
                  <option value="">Sin responder</option>
                  {EMOTIONS.map((em) => (
                    <option key={em} value={em}>{EMOTION_LABEL[em]}</option>
                  ))}
                </Select>
              </Field>
            ))}
            <Field label="Confianza (1–10)" htmlFor="confidence" error={err("review.confidence")}>
              <Select id="confidence" value={state.review.confidence} onChange={(e) => setReview("confidence", e.target.value)}>
                <option value="">Sin responder</option>
                {Array.from({ length: 10 }, (_, i) => String(i + 1)).map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </Select>
            </Field>
            {PSYCHOLOGY_QUESTIONS.map((question) => (
              <Field key={question.key} label={question.label} htmlFor={question.key}>
                <Select id={question.key} value={state.review[question.key]} onChange={(e) => setReview(question.key, e.target.value)}>
                  <option value="">Sin responder</option>
                  <option value="yes">Sí</option>
                  <option value="no">No</option>
                </Select>
              </Field>
            ))}
          </div>
        </Panel>

        {/* ---------------- Review ---------------- */}
        <Panel>
          <PanelHeader title="Review" />
          <div className="grid gap-4 p-4 md:grid-cols-2">
            {REVIEW_TEXTS.map((t) => (
              <Field key={t.key} label={t.label} htmlFor={t.key} error={err(`review.${t.key}`)}>
                <Textarea id={t.key} value={state.review[t.key]} onChange={(e) => setReview(t.key, e.target.value)} rows={3} maxLength={5000} />
              </Field>
            ))}
          </div>
        </Panel>

        {/* ---------------- Etiquetas ---------------- */}
        <Panel>
          <PanelHeader title="Etiquetas" description="Marcá qué condiciones estuvieron presentes y qué errores cometiste: después se comparan los resultados." />
          <div className="flex flex-col gap-4 p-4">
            {(["condition", "mistake", "general"] as const).map((kind) => (
              <div key={kind} className="flex flex-col gap-2">
                <p className="text-sm text-muted">{TAG_KIND_LABEL[kind]}</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {tags.filter((t) => t.kind === kind).map((t) => {
                    const on = state.tag_ids.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => set("tag_ids", on ? state.tag_ids.filter((x) => x !== t.id) : [...state.tag_ids, t.id])}
                        className={cn(
                          "h-7 rounded-md border px-2.5 text-sm transition-colors",
                          on ? "border-chalk bg-raised text-chalk" : "border-line-strong text-muted hover:border-faint hover:text-chalk",
                        )}
                      >
                        {t.name}
                      </button>
                    );
                  })}
                  <QuickCreate
                    label={`Nueva etiqueta: ${TAG_KIND_LABEL[kind].toLowerCase()}`}
                    small
                    onCreate={async (name) => {
                      const res = await createCatalogItem({ kind: "tag", name, tag_kind: kind });
                      if (res.ok && res.id) {
                        setTags((list) => [...list, { id: res.id!, name, kind }]);
                        setState((s) => ({ ...s, tag_ids: [...s.tag_ids, res.id!] }));
                      }
                      return res;
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* ---------------- Vista previa ---------------- */}
      <aside className="xl:sticky xl:top-6 xl:self-start">
        <Panel>
          <PanelHeader title="Resultado" description="Vista previa. Al guardar, la base recalcula todo." />
          {!instrument ? (
            <p className="px-4 py-6 text-sm text-muted">Elegí el instrumento para ver el cálculo.</p>
          ) : !r ? (
            <p className="px-4 py-6 text-sm text-muted">Cargá al menos una ejecución completa.</p>
          ) : (
            <div className="flex flex-col">
              {r.error && <p className="border-b border-line bg-loss-soft px-4 py-2.5 text-sm text-loss" role="alert">{r.error}</p>}
              <div className="flex items-baseline justify-between gap-2 px-4 pt-4">
                <span className={cn("wdth-wide text-2xl font-semibold num", pnlClass(r.netPnl))}>{formatPnl(r.netPnl)}</span>
                {r.outcome ? <Badge tone={OUTCOME_TONE[r.outcome]}>{OUTCOME_LABEL[r.outcome]}</Badge> : <Badge tone="caution">Abierta</Badge>}
              </div>
              <p className="px-4 pb-3 text-sm text-muted">Neto{r.status === "open" ? " realizado hasta ahora" : ""}</p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-line px-4 py-4 text-sm">
                <Stat label="Bruto" value={formatPnl(r.grossPnl)} className={pnlClass(r.grossPnl)} />
                <Stat label="Comisiones + fees" value={formatPnl(new Decimal(r.commissions).plus(r.fees).neg().toString())} />
                <Stat label="Prom. entrada" value={formatPrice(r.avgEntryPrice)} />
                <Stat label="Prom. salida" value={formatPrice(r.avgExitPrice)} />
                <Stat label="Contratos" value={`${r.entryQty} (máx. ${r.maxPosition})`} />
                <Stat label="Posición abierta" value={String(Math.max(0, r.entryQty - r.exitQty))} />
                <Stat label="Puntos" value={formatPrice(r.points, 2)} />
                <Stat label="Ticks" value={formatPrice(r.ticks, 1)} />
                <Stat label="Riesgo" value={r.riskAmount ? formatPnl(r.riskAmount).replace("+", "") : "—"} />
                <Stat label="R múltiple" value={formatR(r.rMultiple)} className={pnlClass(r.rMultiple)} />
                <Stat label="Duración" value={formatDuration(r.durationSeconds)} />
                <Stat label="Día de trading" value={r.tradingDay ?? "—"} />
              </dl>
            </div>
          )}
          <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
            <Link href={state.id ? `/journal/${state.id}` : "/journal"} className={buttonClasses("ghost")}>
              Cancelar
            </Link>
            <Button type="submit" variant="primary" pending={pending}>
              {state.id ? "Guardar cambios" : "Guardar operación"}
            </Button>
          </div>
        </Panel>
      </aside>
    </form>
  );
}

function Stat({ label, value, className }: { label: string; value: ReactNode; className?: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-faint">{label}</dt>
      <dd className={cn("num", className)}>{value}</dd>
    </div>
  );
}

function CellInput({
  label,
  error,
  value,
  onChange,
  className,
  ...props
}: {
  label: string;
  error?: string[];
  value: string;
  onChange: (value: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value">) {
  return (
    <div className="flex flex-col gap-1">
      <Input
        {...props}
        aria-label={label}
        aria-invalid={error?.length ? true : undefined}
        title={error?.[0]}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn("h-8 text-sm num", className)}
      />
      {error?.length ? <span className="max-w-36 text-2xs text-loss">{error[0]}</span> : null}
    </div>
  );
}

/** Botón "+" que abre un campo para crear un elemento del catálogo sin salir del formulario. */
function QuickCreate({
  label,
  onCreate,
  small,
}: {
  label: string;
  onCreate: (name: string) => Promise<{ ok: boolean; error?: string }>;
  small?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();

  const create = () =>
    startTransition(async () => {
      if (!name.trim()) return;
      const res = await onCreate(name.trim());
      if (res.ok) {
        setName("");
        setOpen(false);
      } else {
        toast.error(res.error ?? "No se pudo crear.");
      }
    });

  if (!open) {
    return (
      <Button type="button" variant="ghost" size="sm" aria-label={label} title={label} onClick={() => setOpen(true)} className={small ? "" : "h-9"}>
        <Plus className="size-4" aria-hidden="true" />
      </Button>
    );
  }
  return (
    <div className="flex items-center gap-1">
      <Input
        autoFocus
        aria-label={label}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            create();
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        maxLength={60}
        className={cn("w-36 text-sm", small ? "h-7" : "h-9")}
        placeholder="Nombre"
      />
      <Button type="button" size="sm" pending={pending} onClick={create} className={small ? "" : "h-9"}>
        Crear
      </Button>
    </div>
  );
}
