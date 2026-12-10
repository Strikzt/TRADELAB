"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-col items-start gap-3 py-10">
      <h1 className="wdth-wide text-2xl font-[650]">No se pudo cargar esta sección</h1>
      <p className="max-w-[60ch] text-muted">
        Puede ser un problema de conexión con la base de datos. Probá de nuevo; si sigue fallando, avisá a un administrador
        {error.digest ? ` con este código: ${error.digest}` : ""}.
      </p>
      <Button variant="primary" onClick={reset}>
        Reintentar
      </Button>
    </div>
  );
}
