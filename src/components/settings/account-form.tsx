"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Field, Input, Select, Textarea, fieldA11y } from "@/components/ui/field";
import { Button, SubmitButton } from "@/components/ui/button";
import { saveAccount } from "@/app/(app)/configuracion/cuentas/actions";
import type { ActionResult } from "@/lib/actions";
import type { AccountType } from "@/lib/types/database";

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  personal: "Cuenta propia",
  prop_evaluation: "Prop firm: evaluación",
  prop_funded: "Prop firm: fondeada",
  demo: "Demo / simulación",
  other: "Otra",
};

export type AccountFormValues = {
  id?: string;
  name: string;
  account_type: AccountType;
  broker: string;
  platform: string;
  initial_balance: string;
  opened_on: string;
  notes: string;
};

const EMPTY: AccountFormValues = {
  name: "",
  account_type: "personal",
  broker: "",
  platform: "",
  initial_balance: "",
  opened_on: "",
  notes: "",
};

const errs = (s: ActionResult | null, k: string) => (s && !s.ok ? s.fieldErrors?.[k] : undefined);

function AccountFields({ initial, onDone }: { initial: AccountFormValues; onDone: () => void }) {
  const [state, action] = useActionState(saveAccount, null);
  const handled = useRef<ActionResult | null>(null);
  const v = (k: keyof AccountFormValues) => (state && !state.ok ? state.values?.[k] ?? "" : initial[k] ?? "");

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
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" htmlFor="name" error={errs(state, "name")} className="sm:col-span-2">
          <Input {...fieldA11y("name", errs(state, "name"))} defaultValue={v("name")} placeholder="Ej.: Apex 50K #2" required />
        </Field>
        <Field label="Tipo" htmlFor="account_type" error={errs(state, "account_type")}>
          <Select {...fieldA11y("account_type", errs(state, "account_type"))} defaultValue={v("account_type")}>
            {Object.entries(ACCOUNT_TYPE_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Saldo inicial (USD)"
          htmlFor="initial_balance"
          error={errs(state, "initial_balance")}
          hint="Para calcular balance y retorno %."
        >
          <Input
            {...fieldA11y("initial_balance", errs(state, "initial_balance"), true)}
            defaultValue={v("initial_balance")}
            inputMode="decimal"
            placeholder="50000"
            className="num"
            required
          />
        </Field>
        <Field label="Broker" htmlFor="broker" error={errs(state, "broker")}>
          <Input {...fieldA11y("broker", errs(state, "broker"))} defaultValue={v("broker")} placeholder="Ej.: Tradovate, AMP" />
        </Field>
        <Field label="Plataforma" htmlFor="platform" error={errs(state, "platform")}>
          <Input {...fieldA11y("platform", errs(state, "platform"))} defaultValue={v("platform")} placeholder="Ej.: NinjaTrader, Rithmic" />
        </Field>
        <Field label="Fecha de apertura" htmlFor="opened_on" error={errs(state, "opened_on")}>
          <Input {...fieldA11y("opened_on", errs(state, "opened_on"))} type="date" defaultValue={v("opened_on")} />
        </Field>
        <Field label="Notas" htmlFor="notes" error={errs(state, "notes")} className="sm:col-span-2">
          <Textarea {...fieldA11y("notes", errs(state, "notes"))} defaultValue={v("notes")} rows={2} />
        </Field>
      </div>
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <SubmitButton>{initial.id ? "Guardar cambios" : "Crear cuenta"}</SubmitButton>
      </div>
    </form>
  );
}

/** Abre el formulario de cuenta en un diálogo (crear o editar). */
export function AccountDialog({
  initial,
  trigger,
  triggerVariant = "secondary",
  triggerLabel,
}: {
  initial?: AccountFormValues;
  trigger?: ReactNode;
  triggerVariant?: "primary" | "secondary" | "ghost";
  triggerLabel?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const editing = Boolean(initial?.id);
  const close = () => dialog.current?.close();

  return (
    <>
      <Button
        type="button"
        variant={triggerVariant}
        size={editing ? "sm" : "md"}
        aria-label={triggerLabel}
        onClick={() => dialog.current?.showModal()}
      >
        {trigger ?? (
          <>
            <Plus className="size-4" aria-hidden="true" /> Nueva cuenta
          </>
        )}
      </Button>
      <dialog ref={dialog} className="tl-dialog !max-w-xl" aria-label={editing ? "Editar cuenta" : "Nueva cuenta"}>
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-lg font-semibold">{editing ? "Editar cuenta" : "Nueva cuenta"}</h2>
        </div>
        <div className="p-5">
          <AccountFields key={initial?.id ?? "new"} initial={initial ?? EMPTY} onDone={close} />
        </div>
      </dialog>
    </>
  );
}
