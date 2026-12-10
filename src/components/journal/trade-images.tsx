"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ImagePlus, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { registerTradeImage, deleteTradeImage } from "@/app/(app)/journal/actions";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/ui/action";
import { cn } from "@/lib/cn";

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export type TradeImage = { id: string; url: string | null; caption: string | null };

/**
 * Capturas de la operación. Se suben directo a Storage desde el navegador
 * (carpeta del dueño de la operación) y después se registran en la base.
 * Acepta elegir archivos, arrastrarlos o pegarlos (Ctrl+V desde TradingView).
 */
export function TradeImages({
  tradeId,
  ownerId,
  images,
  canWrite,
}: {
  tradeId: string;
  ownerId: string;
  images: TradeImage[];
  canWrite: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [dragging, setDragging] = useState(false);

  const upload = (files: File[]) =>
    startTransition(async () => {
      const supabase = createClient();
      for (const file of files) {
        const ext = TYPES[file.type];
        if (!ext) {
          toast.error(`${file.name || "La imagen"}: solo PNG, JPG o WebP.`);
          continue;
        }
        if (file.size > MAX_BYTES) {
          toast.error(`${file.name || "La imagen"} pesa más de 5 MB.`);
          continue;
        }
        const path = `${ownerId}/${tradeId}/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage.from("trade-images").upload(path, file, { contentType: file.type });
        if (error) {
          toast.error("No se pudo subir la captura. Probá de nuevo.");
          continue;
        }
        const result = await registerTradeImage({ tradeId, path });
        if (result.ok) toast.success(result.message ?? "Captura agregada.");
        else toast.error(result.error);
      }
    });

  const fromList = (list: FileList | null | undefined) => (list ? Array.from(list).filter((f) => f.type.startsWith("image/")) : []);

  return (
    <div className="flex flex-col gap-3 p-4">
      {images.length > 0 && (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {images.map((img, i) => (
            <li key={img.id} className="group relative overflow-hidden rounded-md border border-line bg-canvas">
              {img.url ? (
                <a href={img.url} target="_blank" rel="noreferrer" className="block">
                  {/* URL firmada y temporal: no pasa por el optimizador de imágenes */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.url} alt={img.caption ?? `Captura ${i + 1}`} className="aspect-video w-full object-contain" loading="lazy" />
                </a>
              ) : (
                <p className="p-4 text-sm text-muted">No se pudo cargar la captura.</p>
              )}
              {img.caption && <p className="border-t border-line px-3 py-2 text-sm text-muted">{img.caption}</p>}
              {canWrite && (
                <div className="absolute top-2 right-2 rounded-md bg-canvas/80 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                  <ConfirmAction
                    action={deleteTradeImage}
                    payload={{ id: img.id }}
                    triggerLabel={`Eliminar captura ${i + 1}`}
                    trigger={<Trash2 className="size-4" aria-hidden="true" />}
                    title="¿Eliminar la captura?"
                    description="Se borra el archivo. No se puede deshacer."
                    confirmLabel="Eliminar captura"
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {canWrite ? (
        <div
          tabIndex={0}
          role="group"
          aria-label="Agregar capturas: elegí, arrastrá o pegá una imagen"
          onPaste={(e) => {
            const files = fromList(e.clipboardData.files);
            if (files.length) {
              e.preventDefault();
              upload(files);
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            upload(fromList(e.dataTransfer.files));
          }}
          className={cn(
            "flex flex-col items-center gap-2 rounded-md border border-dashed px-4 py-6 text-center transition-colors focus-visible:border-chalk focus-visible:outline-none",
            dragging ? "border-chalk bg-raised" : "border-line-strong",
          )}
        >
          <p className="text-sm text-muted">Arrastrá una imagen, pegala con Ctrl+V acá, o elegila. PNG, JPG o WebP, hasta 5 MB.</p>
          <Button type="button" size="sm" pending={pending} onClick={() => input.current?.click()}>
            <ImagePlus className="size-4" aria-hidden="true" /> Elegir imágenes
          </Button>
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              upload(fromList(e.target.files));
              e.target.value = "";
            }}
          />
        </div>
      ) : images.length === 0 ? (
        <p className="text-sm text-muted">Sin capturas.</p>
      ) : null}
    </div>
  );
}
