"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Field, Input, Select, fieldA11y } from "@/components/ui/field";
import { Button, SubmitButton } from "@/components/ui/button";
import { saveInstrument } from "@/app/(app)/configuracion/instrumentos/actions";
import type { ActionResult } from "@/lib/actions";

export type InstrumentFormValues = {
  id?: string;
  symbol: string;
  name: string;
  exchange: string;
  asset_class: string;
  tick_size: string;
  point_value: string;
  default_commission_per_side: string;
  is_micro: boolean;
  is_active: boolean;
};

const ASSET_CLASS: Record<string, string> = {
  index: "Índice",
  energy: "Energía",
  metal: "Metal",
  rates: "Tasas",
  currency: "Moneda",
  agriculture: "Agrícola",
  crypto: "Cripto",
  other: "Otro",
};

const EMPTY: InstrumentFormValues = {
  symbol: "",
  name: "",
  exchange: "CME",
  asset_class: "index",
  tick_size: "",
  point_value: "",
  default_commission_per_side: "",
  is_micro: false,
  is_active: true,
};

const errs = (s: ActionResult | null, k: string) => (s && !s.ok ? s.fieldErrors?.[k] : undefined);

function InstrumentFields({ initial, trades, onDone }: { initial: InstrumentFormValues; trades: number; onDone: () => void }) {
  const [state, action] = useActionState(saveInstrument, null);
  const handled = useRef<ActionResult | null>(null);
  const v = (k: keyof InstrumentFormValues) =>
    state && !state.ok ? (state.values?.[k] ?? "") : String(initial[k] ?? "");

  useEffect(() => {
    if (!state || handled.current === state) return;
    handled.current = state;
    if (state.ok) {
      toast.success(state.message ?? "Guardado.");
      onDone();
    } else if (!state.fieldErrors) {
      toast.error(state.error);
    }
  }, [state, onDone]);

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      {initial.id && trades > 0 && (
        <p className="rounded-md bg-caution-soft px-3 py-2 text-sm text-caution">
          Este instrumento tiene {trades} {trades === 1 ? "operación" : "operaciones"}. Si cambiás el tick o el valor por punto,
          se recalculan todas. La comisión por defecto solo se aplica a fills nuevos.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Símbolo" htmlFor="symbol" error={errs(state, "symbol")}>
          <Input {...fieldA11y("symbol", errs(state, "symbol"))} defaultValue={v("symbol")} className="uppercase" maxLength={10} required />
        </Field>
        <Field label="Exchange" htmlFor="exchange" error={errs(state, "exchange")}>
          <Input {...fieldA11y("exchange", errs(state, "exchange"))} defaultValue={v("exchange")} maxLength={20} required />
        </Field>
        <Field label="Nombre" htmlFor="name" error={errs(state, "name")} className="sm:col-span-2">
          <Input {...fieldA11y("name", errs(state, "name"))} defaultValue={v("name")} maxLength={80} required />
        </Field>
        <Field label="Clase" htmlFor="asset_class" error={errs(state, "asset_class")}>
          <Select {...fieldA11y("asset_class", errs(state, "asset_class"))} defaultValue={v("asset_class")}>
            {Object.entries(ASSET_CLASS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Tick" htmlFor="tick_size" error={errs(state, "tick_size")} hint="Movimiento mínimo de precio.">
          <Input {...fieldA11y("tick_size", errs(state, "tick_size"), true)} defaultValue={v("tick_size")} inputMode="decimal" className="num" required />
        </Field>
        <Field label="USD por punto" htmlFor="point_value" error={errs(state, "point_value")} hint="Multiplicador del contrato.">
          <Input {...fieldA11y("point_value", errs(state, "point_value"), true)} defaultValue={v("point_value")} inputMode="decimal" className="num" required />
        </Field>
        <Field
          label="Comisión por lado (USD)"
          htmlFor="default_commission_per_side"
          error={errs(state, "default_commission_per_side")}
          hint="Por contrato. Cada cuenta puede tener la suya."
        >
          <Input
            {...fieldA11y("default_commission_per_side", errs(state, "default_commission_per_side"), true)}
            defaultValue={v("default_commission_per_side")}
            inputMode="decimal"
            placeholder="0"
            className="num"
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="is_micro" defaultChecked={state && !state.ok ? state.values?.is_micro === "on" : initial.is_micro} className="size-4 accent-chalk" />
          Contrato micro
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="is_active" defaultChecked={state && !state.ok ? state.values?.is_active === "on" : initial.is_active} className="size-4 accent-chalk" />
          Activo (aparece al cargar operaciones)
        </label>
      </div>
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <SubmitButton>{initial.id ? "Guardar cambios" : "Crear instrumento"}</SubmitButton>
      </div>
    </form>
  );
}

export function InstrumentDialog({
  initial,
  trades = 0,
  trigger,
  triggerLabel,
}: {
  initial?: InstrumentFormValues;
  trades?: number;
  trigger?: ReactNode;
  triggerLabel?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const editing = Boolean(initial?.id);
  const close = () => dialog.current?.close();
  return (
    <>
      <Button
        type="button"
        variant={editing ? "ghost" : "secondary"}
        size={editing ? "sm" : "md"}
        aria-label={triggerLabel}
        onClick={() => dialog.current?.showModal()}
      >
        {trigger ?? (
          <>
            <Plus className="size-4" aria-hidden="true" /> Nuevo instrumento
          </>
        )}
      </Button>
      <dialog ref={dialog} className="tl-dialog !max-w-xl" aria-label={editing ? "Editar instrumento" : "Nuevo instrumento"}>
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-lg font-semibold">{editing ? `Editar ${initial?.symbol}` : "Nuevo instrumento"}</h2>
        </div>
        <div className="p-5">
          <InstrumentFields key={initial?.id ?? "new"} initial={initial ?? EMPTY} trades={trades} onDone={close} />
        </div>
      </dialog>
    </>
  );
}
