"use client";

import Link from "next/link";
import { useActionState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { Field, Input, fieldA11y } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/button";
import { login, register, requestPasswordReset, resetPassword } from "@/app/(auth)/actions";
import type { ActionResult } from "@/lib/actions";

function FormError({ state }: { state: ActionResult | null }) {
  if (!state || state.ok) return null;
  return (
    <p role="alert" className="rounded-md border border-loss/30 bg-loss-soft px-3 py-2 text-sm text-loss">
      {state.error}
    </p>
  );
}

function FormSuccess({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="status" className="rounded-md border border-profit/30 bg-profit-soft px-3 py-2 text-sm text-profit">
      {message}
    </p>
  );
}

const errs = (state: ActionResult | null, key: string) => (state && !state.ok ? state.fieldErrors?.[key] : undefined);
const val = (state: ActionResult | null, key: string) => (state && !state.ok ? state.values?.[key] : undefined);

// ---------------------------------------------------------------------------

export function LoginForm() {
  const [state, action] = useActionState(login, null);
  const params = useSearchParams();
  const linkError = params.get("error") === "enlace";

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={params.get("next") ?? "/"} />
      {linkError && !state && (
        <p role="alert" className="rounded-md border border-caution/30 bg-caution-soft px-3 py-2 text-sm text-caution">
          El enlace venció o ya se usó. Ingresá con tu contraseña o pedí uno nuevo.
        </p>
      )}
      <FormError state={state} />
      <Field label="Email" htmlFor="email" error={errs(state, "email")}>
        <Input {...fieldA11y("email", errs(state, "email"))} defaultValue={val(state, "email")} type="email" autoComplete="email" required autoFocus />
      </Field>
      <Field label="Contraseña" htmlFor="password" error={errs(state, "password")}>
        <Input {...fieldA11y("password", errs(state, "password"))} type="password" autoComplete="current-password" required />
      </Field>
      <SubmitButton className="mt-1 w-full">Ingresar</SubmitButton>
      <div className="flex justify-between text-sm">
        <Link href="/recuperar" className="text-muted underline-offset-4 hover:text-chalk hover:underline">
          Olvidé mi contraseña
        </Link>
        <Link href="/registro" className="text-muted underline-offset-4 hover:text-chalk hover:underline">
          Crear cuenta
        </Link>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------

const noopSubscribe = () => () => {};

export function RegisterForm() {
  const [state, action] = useActionState(register, null);
  const timezone = useSyncExternalStore(
    noopSubscribe,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => "",
  );

  if (state?.ok) {
    return (
      <div className="flex flex-col gap-4">
        <FormSuccess message={state.message} />
        <Link href="/login" className="text-sm text-muted underline-offset-4 hover:text-chalk hover:underline">
          Volver a ingresar
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="timezone" value={timezone} />
      <FormError state={state} />
      <Field label="Nombre" htmlFor="full_name" error={errs(state, "full_name")}>
        <Input {...fieldA11y("full_name", errs(state, "full_name"))} defaultValue={val(state, "full_name")} autoComplete="name" required autoFocus />
      </Field>
      <Field
        label="Usuario"
        htmlFor="username"
        error={errs(state, "username")}
        hint="Así te ve el grupo. Minúsculas, números o guion bajo."
      >
        <Input
          {...fieldA11y("username", errs(state, "username"), true)} defaultValue={val(state, "username")}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
      </Field>
      <Field label="Email" htmlFor="email" error={errs(state, "email")}>
        <Input {...fieldA11y("email", errs(state, "email"))} defaultValue={val(state, "email")} type="email" autoComplete="email" required />
      </Field>
      <Field label="Contraseña" htmlFor="password" error={errs(state, "password")} hint="Mínimo 8 caracteres.">
        <Input {...fieldA11y("password", errs(state, "password"), true)} type="password" autoComplete="new-password" required />
      </Field>
      <Field label="Repetir contraseña" htmlFor="password_confirm" error={errs(state, "password_confirm")}>
        <Input
          {...fieldA11y("password_confirm", errs(state, "password_confirm"))}
          type="password"
          autoComplete="new-password"
          required
        />
      </Field>
      <SubmitButton className="mt-1 w-full">Crear cuenta</SubmitButton>
      <p className="text-sm text-muted">
        ¿Ya tenés cuenta?{" "}
        <Link href="/login" className="text-chalk underline-offset-4 hover:underline">
          Ingresar
        </Link>
      </p>
    </form>
  );
}

// ---------------------------------------------------------------------------

export function RecoverForm() {
  const [state, action] = useActionState(requestPasswordReset, null);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state?.ok ? <FormSuccess message={state.message} /> : <FormError state={state} />}
      <Field label="Email" htmlFor="email" error={errs(state, "email")}>
        <Input {...fieldA11y("email", errs(state, "email"))} defaultValue={val(state, "email")} type="email" autoComplete="email" required autoFocus />
      </Field>
      <SubmitButton className="mt-1 w-full">Enviar enlace</SubmitButton>
      <Link href="/login" className="text-sm text-muted underline-offset-4 hover:text-chalk hover:underline">
        Volver a ingresar
      </Link>
    </form>
  );
}

// ---------------------------------------------------------------------------

export function ResetForm() {
  const [state, action] = useActionState(resetPassword, null);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <FormError state={state} />
      <Field label="Contraseña nueva" htmlFor="password" error={errs(state, "password")} hint="Mínimo 8 caracteres.">
        <Input {...fieldA11y("password", errs(state, "password"), true)} type="password" autoComplete="new-password" required autoFocus />
      </Field>
      <Field label="Repetir contraseña" htmlFor="password_confirm" error={errs(state, "password_confirm")}>
        <Input
          {...fieldA11y("password_confirm", errs(state, "password_confirm"))}
          type="password"
          autoComplete="new-password"
          required
        />
      </Field>
      <SubmitButton className="mt-1 w-full">Guardar contraseña</SubmitButton>
    </form>
  );
}
