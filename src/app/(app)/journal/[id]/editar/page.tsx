import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import Decimal from "decimal.js";
import { requireMember } from "@/lib/auth/session";
import { loadCatalog } from "@/lib/journal/catalog";
import { loadTrade } from "@/lib/journal/trade";
import { tradeFormOptions } from "@/lib/journal/form-props";
import { EMPTY_REVIEW, TradeForm, type ReviewState } from "@/components/journal/trade-form";
import { PageHeader, PageSkeleton } from "@/components/ui/misc";
import { utcToZonedParts } from "@/lib/time";

export const metadata: Metadata = { title: "Editar operación" };

export default function EditTradePage(props: PageProps<"/journal/[id]/editar">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Editar operación" description="Al guardar, la base recalcula el resultado completo." />
      <Suspense fallback={<PageSkeleton rows={8} />}>
        <EditTrade params={props.params} />
      </Suspense>
    </div>
  );
}

const tri = (v: boolean | null | undefined) => (v === true ? "yes" : v === false ? "no" : "");
/** numeric de Postgres → texto para el campo, sin ceros sobrantes. */
const plain = (v: string | null | undefined) => (v === null || v === undefined ? "" : new Decimal(v).toString());

async function EditTrade({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMember();
  const { id } = await params;
  const detail = await loadTrade(id);
  if (!detail) notFound();
  const { trade, executions, review, tagIds } = detail;
  if (trade.user_id !== me.id && me.role !== "admin") redirect(`/journal/${id}`);

  const catalog = await loadCatalog();
  const options = tradeFormOptions(catalog, me, {
    accountId: trade.account_id,
    instrumentId: trade.instrument_id,
    strategyId: trade.strategy_id,
    setupId: trade.setup_id,
  });

  const reviewState: ReviewState = review
    ? {
        emotion_before: review.emotion_before ?? "",
        emotion_during: review.emotion_during ?? "",
        emotion_after: review.emotion_after ?? "",
        confidence: review.confidence ? String(review.confidence) : "",
        followed_plan: tri(review.followed_plan),
        moved_stop: tri(review.moved_stop),
        closed_early: tri(review.closed_early),
        fomo: tri(review.fomo),
        revenge_trade: tri(review.revenge_trade),
        entry_reason: review.entry_reason ?? "",
        setup_rationale: review.setup_rationale ?? "",
        exit_reason: review.exit_reason ?? "",
        mistakes: review.mistakes ?? "",
        lessons: review.lessons ?? "",
        notes: review.notes ?? "",
      }
    : EMPTY_REVIEW;

  return (
    <TradeForm
      timezone={me.timezone}
      {...options}
      initial={{
        id: trade.id,
        account_id: trade.account_id,
        instrument_id: trade.instrument_id,
        direction: trade.direction,
        contract_code: trade.contract_code ?? "",
        strategy_id: trade.strategy_id ?? "",
        setup_id: trade.setup_id ?? "",
        session_id: trade.session_is_manual ? (trade.session_id ?? "") : "",
        timeframe: trade.timeframe ?? "",
        planned_stop: plain(trade.planned_stop),
        planned_target: plain(trade.planned_target),
        initial_risk: plain(trade.initial_risk),
        slippage: plain(trade.slippage),
        executions: executions.map((x) => {
          const local = utcToZonedParts(x.executed_at, me.timezone);
          const auto = x.commission_source !== "fill";
          return {
            key: x.id,
            id: x.id,
            side: x.side,
            quantity: String(x.quantity),
            price: plain(x.price),
            date: local.date,
            time: local.time,
            commission: auto ? "" : plain(x.commission),
            fees: new Decimal(x.fees).isZero() ? "" : plain(x.fees),
            savedRatePerUnit: auto ? new Decimal(x.commission).dividedBy(x.quantity).toString() : undefined,
          };
        }),
        review: reviewState,
        tag_ids: tagIds,
      }}
    />
  );
}
