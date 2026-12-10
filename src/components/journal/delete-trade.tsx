"use client";

import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ConfirmAction } from "@/components/ui/action";
import { deleteTrade } from "@/app/(app)/journal/actions";

export function DeleteTradeButton({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  return (
    <ConfirmAction
      action={async (payload: { id: string }) => {
        const result = await deleteTrade(payload);
        if (result.ok) router.push("/journal");
        return result;
      }}
      payload={{ id }}
      triggerVariant="secondary"
      triggerSize="md"
      trigger={
        <>
          <Trash2 className="size-4" aria-hidden="true" /> Eliminar
        </>
      }
      title={`¿Eliminar ${label}?`}
      description="Se borran la operación, sus ejecuciones, el review, las etiquetas y las capturas. No se puede deshacer."
      confirmLabel="Eliminar operación"
    />
  );
}
