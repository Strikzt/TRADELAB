"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Percent } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { saveAccountCommissions } from "@/app/(app)/configuracion/cuentas/actions";

type Instrument = { id: string; symbol: string; name: string; defaultCommission: string };

/** Comisión por lado y por contrato de una cuenta, por instrumento. */
export function AccountCommissionsDialog({
  accountId,
  accountName,
  instruments,
  rates: initialRates,
}: {
  accountId: string;
  accountName: string;
  instruments: Instrument[];
  /** instrument_id → comisión guardada para esta cuenta. */
  rates: Record<string, string>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [rates, setRates] = useState<Record<string, string>>(() =>
    Object.fromEntries(instruments.map((i) => [i.id, initialRates[i.id] ?? ""])),
  );
  const [reapply, setReapply] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      const result = await saveAccountCommissions({ accountId, rates, reapply });
      if (result.ok) {
        toast.success(result.message ?? "Guardado.");
        setErrors({});
        dialog.current?.close();
      } else {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
      }
    });

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={`Comisiones de ${accountName}`}
        title="Comisiones"
        onClick={() => dialog.current?.showModal()}
      >
        <Percent className="size-4" aria-hidden="true" />
      </Button>
      <dialog ref={dialog} className="tl-dialog !max-w-lg" aria-label={`Comisiones de ${accountName}`}>
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-lg font-semibold">Comisiones · {accountName}</h2>
          <p className="mt-1 text-sm text-muted">
            Por lado y por contrato, lo que cobra tu broker en esta cuenta. Vacío: se usa la del instrumento. Si el broker te
            informa la comisión de un fill, esa manda.
          </p>
        </div>
        <div className="max-h-[55vh] overflow-y-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 border-b border-line bg-panel text-faint">
              <tr>
                <th scope="col" className="px-5 py-2 font-normal">Instrumento</th>
                <th scope="col" className="px-5 py-2 text-right font-normal">Del instrumento</th>
                <th scope="col" className="px-5 py-2 text-right font-normal">De esta cuenta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {instruments.map((i) => (
                <tr key={i.id}>
                  <td className="px-5 py-2">
                    <span className="font-semibold">{i.symbol}</span>
                    <span className="ml-2 text-faint">{i.name}</span>
                  </td>
                  <td className="px-5 py-2 text-right num text-muted">{i.defaultCommission}</td>
                  <td className="px-5 py-1.5">
                    <Input
                      aria-label={`Comisión de ${i.symbol} en ${accountName}`}
                      aria-invalid={errors[i.id] ? true : undefined}
                      title={errors[i.id]?.[0]}
                      value={rates[i.id] ?? ""}
                      onChange={(e) => setRates((r) => ({ ...r, [i.id]: e.target.value }))}
                      inputMode="decimal"
                      placeholder={i.defaultCommission}
                      className="ml-auto h-8 w-24 text-right text-sm num"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-3 border-t border-line px-5 py-3">
          <label className="flex items-start gap-2 text-sm text-muted">
            <input type="checkbox" checked={reapply} onChange={(e) => setReapply(e.target.checked)} className="mt-0.5 size-4 accent-chalk" />
            Aplicar también a las operaciones ya cargadas en esta cuenta (solo fills con comisión automática; los informados
            por el broker no se tocan).
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => dialog.current?.close()} disabled={pending}>
              Cancelar
            </Button>
            <Button type="button" variant="primary" pending={pending} onClick={save}>
              Guardar comisiones
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
