"use client";

import { useRef, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";
import type { ActionResult } from "@/lib/actions";

type ServerAction<P> = (payload: P) => Promise<ActionResult>;

function notify(result: ActionResult) {
  if (result.ok) {
    if (result.message) toast.success(result.message);
  } else {
    toast.error(result.error);
  }
}

/** Botón que ejecuta una Server Action y muestra el resultado. */
export function ActionButton<P>({
  action,
  payload,
  children,
  ...buttonProps
}: { action: ServerAction<P>; payload: P; children: ReactNode } & Omit<ButtonProps, "onClick" | "pending">) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      {...buttonProps}
      pending={pending}
      onClick={() => startTransition(async () => notify(await action(payload)))}
    >
      {children}
    </Button>
  );
}

/** Acción destructiva o importante: pide confirmación antes de ejecutar. */
export function ConfirmAction<P>({
  action,
  payload,
  trigger,
  title,
  description,
  confirmLabel,
  triggerVariant = "ghost",
  triggerSize = "sm",
  triggerLabel,
}: {
  action: ServerAction<P>;
  payload: P;
  trigger: ReactNode;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  triggerVariant?: ButtonProps["variant"];
  triggerSize?: ButtonProps["size"];
  triggerLabel?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();

  const confirm = () =>
    startTransition(async () => {
      const result = await action(payload);
      notify(result);
      if (result.ok) dialog.current?.close();
    });

  return (
    <>
      <Button
        type="button"
        variant={triggerVariant}
        size={triggerSize}
        aria-label={triggerLabel}
        onClick={() => dialog.current?.showModal()}
      >
        {trigger}
      </Button>
      <dialog ref={dialog} className="tl-dialog" aria-labelledby="confirm-title">
        <div className="flex flex-col gap-2 p-5">
          <h2 id="confirm-title" className="text-lg font-semibold">
            {title}
          </h2>
          <div className="text-muted">{description}</div>
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <Button type="button" variant="ghost" onClick={() => dialog.current?.close()} disabled={pending}>
            Cancelar
          </Button>
          <Button type="button" variant="danger" pending={pending} onClick={confirm}>
            {confirmLabel}
          </Button>
        </div>
      </dialog>
    </>
  );
}
