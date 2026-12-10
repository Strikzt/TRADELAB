import type { Metadata } from "next";
import { Suspense } from "react";
import { requireMember } from "@/lib/auth/session";
import { loadCatalog } from "@/lib/journal/catalog";
import { tradeFormOptions } from "@/lib/journal/form-props";
import { EMPTY_REVIEW, TradeForm, newKey } from "@/components/journal/trade-form";
import { EmptyState, PageHeader, PageSkeleton, Panel } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button-link";
import { todayIn, formatTimeIn } from "@/lib/time";

export const metadata: Metadata = { title: "Nueva operación" };

export default function NewTradePage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Nueva operación" description="Cargá cada fill: el P&L, las comisiones y el R se calculan solos." />
      <Suspense fallback={<PageSkeleton rows={8} />}>
        <NewTrade />
      </Suspense>
    </div>
  );
}

async function NewTrade() {
  const me = await requireMember();
  const catalog = await loadCatalog();
  const options = tradeFormOptions(catalog, me);
  const myAccounts = options.accounts.filter((a) => a.ownerId === me.id);

  if (!options.accounts.length) {
    return (
      <Panel>
        <EmptyState
          title="Primero creá una cuenta de trading"
          action={<ButtonLink href="/configuracion/cuentas" variant="primary">Ir a Cuentas</ButtonLink>}
        >
          Cada operación queda asociada a una cuenta activa (propia, evaluación de prop firm, demo…).
        </EmptyState>
      </Panel>
    );
  }

  const now = new Date();
  // Con una sola cuenta propia, ya queda elegida
  const defaultAccount = myAccounts.length === 1 ? myAccounts[0]!.id : "";

  return (
    <TradeForm
      timezone={me.timezone}
      {...options}
      initial={{
        account_id: defaultAccount,
        instrument_id: "",
        direction: "long",
        contract_code: "",
        strategy_id: "",
        setup_id: "",
        session_id: "",
        timeframe: "",
        planned_stop: "",
        planned_target: "",
        initial_risk: "",
        slippage: "",
        executions: [
          {
            key: newKey(),
            side: "buy",
            quantity: "1",
            price: "",
            date: todayIn(me.timezone, now),
            time: `${formatTimeIn(now, me.timezone)}:00`,
            commission: "",
            fees: "",
          },
        ],
        review: EMPTY_REVIEW,
        tag_ids: [],
      }}
    />
  );
}
