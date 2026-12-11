"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Field, Input, fieldA11y } from "@/components/ui/field";
import { Button, SubmitButton } from "@/components/ui/button";
import { saveSession } from "@/app/(app)/configuracion/instrumentos/actions";
import type { ActionResult } from "@/lib/actions";

export type SessionFormValues = {
  id?: string;
  name: string;
  start_time: string;
  end_time: string;
  color: string;
  sort_order: string;
  is_active: boolean;
};

const EMPTY: SessionFormValues = {
  name: "",
  start_time: "",
  end_time: "",
  color: "",
  sort_order: "0",
  is_active: true,
};

const errs = (s: ActionResult | null, k: string) => (s && !s.ok ? s.fieldErrors?.[k] : undefined);

function SessionFields({ initial, onDone }: { initial: SessionFormValues; onDone: () => void }) {
  const [state, action] = useActionState(saveSession, null);
  const handled = useRef<ActionResult | null>(null);
  const v = (k: keyof SessionFormValues) => (state && !state.ok ? (state.values?.[k] ?? "") : String(initial[k] ?? ""));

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
      <p className="text-sm text-muted">
        Horario de Nueva York. Si el fin es anterior al inicio, la sesión cruza la medianoche (Asia: 18:00 a 02:00). Si dos
        sesiones se superponen, gana la de menor orden: sirve para kill zones dentro de una sesión más larga.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" htmlFor="name" error={errs(state, "name")} className="sm:col-span-2">
          <Input {...fieldA11y("name", errs(state, "name"))} defaultValue={v("name")} maxLength={40} required />
        </Field>
        <Field label="Inicio (NY)" htmlFor="start_time" error={errs(state, "start_time")}>
          <Input {...fieldA11y("start_time", errs(state, "start_time"))} type="time" defaultValue={v("start_time")} className="num" required />
        </Field>
        <Field label="Fin (NY)" htmlFor="end_time" error={errs(state, "end_time")}>
          <Input {...fieldA11y("end_time", errs(state, "end_time"))} type="time" defaultValue={v("end_time")} className="num" required />
        </Field>
        <Field label="Orden" htmlFor="sort_order" error={errs(state, "sort_order")} hint="Menor = primero y con prioridad.">
          <Input {...fieldA11y("sort_order", errs(state, "sort_order"), true)} defaultValue={v("sort_order")} inputMode="numeric" className="num" />
        </Field>
        <Field label="Color" htmlFor="color" error={errs(state, "color")} hint="Para los gráficos (Fase 4).">
          <Input {...fieldA11y("color", errs(state, "color"))} type="color" defaultValue={v("color") || "#5d6673"} className="h-9 p-1" />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input
            type="checkbox"
            name="is_active"
            defaultChecked={state && !state.ok ? state.values?.is_active === "on" : initial.is_active}
            className="size-4 accent-chalk"
          />
          Activa (se asigna sola a las operaciones)
        </label>
      </div>
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <SubmitButton>{initial.id ? "Guardar sesión" : "Crear sesión"}</SubmitButton>
      </div>
    </form>
  );
}

export function SessionDialog({
  initial,
  trigger,
  triggerLabel,
}: {
  initial?: SessionFormValues;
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
            <Plus className="size-4" aria-hidden="true" /> Nueva sesión
          </>
        )}
      </Button>
      <dialog ref={dialog} className="tl-dialog !max-w-lg" aria-label={editing ? "Editar sesión" : "Nueva sesión"}>
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-lg font-semibold">{editing ? `Editar ${initial?.name}` : "Nueva sesión"}</h2>
        </div>
        <div className="p-5">
          <SessionFields key={initial?.id ?? "new"} initial={initial ?? EMPTY} onDone={close} />
        </div>
      </dialog>
    </>
  );
}
