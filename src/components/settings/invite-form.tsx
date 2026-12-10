"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { Field, Input, Select, fieldA11y } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/button";
import { preapproveEmail } from "@/app/(app)/configuracion/usuarios/actions";
import type { ActionResult } from "@/lib/actions";

const errs = (s: ActionResult | null, k: string) => (s && !s.ok ? s.fieldErrors?.[k] : undefined);

export function InviteForm() {
  const [state, action] = useActionState(preapproveEmail, null);
  const handled = useRef<ActionResult | null>(null);

  useEffect(() => {
    if (!state || handled.current === state) return;
    handled.current = state;
    if (state.ok) toast.success(state.message ?? "Listo.");
    else if (!state.fieldErrors) toast.error(state.error);
  }, [state]);

  const v = (k: string) => (state && !state.ok ? state.values?.[k] : undefined);

  return (
    <form action={action} className="flex flex-col gap-3 sm:flex-row sm:items-start" noValidate>
      <Field label="Email" htmlFor="invite_email" error={errs(state, "email")} className="flex-1">
        <Input
          {...fieldA11y("invite_email", errs(state, "email"))}
          name="email"
          type="email"
          placeholder="trader@email.com"
          defaultValue={v("email")}
          required
        />
      </Field>
      <Field label="Rol" htmlFor="invite_role" error={errs(state, "role")} className="sm:w-36">
        <Select {...fieldA11y("invite_role", errs(state, "role"))} name="role" defaultValue={v("role") ?? "member"}>
          <option value="member">Miembro</option>
          <option value="admin">Admin</option>
        </Select>
      </Field>
      <SubmitButton className="sm:mt-[1.625rem]">Pre-aprobar</SubmitButton>
    </form>
  );
}
