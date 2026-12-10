import { cn } from "@/lib/cn";

/**
 * Marca: una vela (cuerpo + mecha) en tiza, sin color — el color en TRADELAB
 * se reserva para los datos. Wordmark en Archivo expandido.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className={cn("size-5 shrink-0", className)}>
      <rect x="9.25" y="1.5" width="1.5" height="17" rx="0.75" fill="currentColor" opacity="0.55" />
      <rect x="5.5" y="5" width="9" height="9.5" rx="1.5" fill="currentColor" />
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-chalk", className)}>
      <LogoMark />
      {!compact && (
        <span className="wdth-expanded text-[15px] leading-none font-[780] tracking-[-0.01em]">TRADELAB</span>
      )}
      <span className="sr-only">TRADELAB</span>
    </span>
  );
}
