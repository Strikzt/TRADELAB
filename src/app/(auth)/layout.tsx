import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="px-6 pt-6 sm:px-10 sm:pt-8">
        <Link href="/login" className="inline-flex rounded-sm">
          <Logo />
        </Link>
      </header>
      <main className="flex flex-1 items-start justify-center px-6 pt-[12vh] pb-16 sm:items-center sm:pt-0">
        <div className="w-full max-w-[22rem] animate-rise">{children}</div>
      </main>
      <footer className="relative overflow-hidden px-6 pb-6 sm:px-10">
        <p className="relative z-10 text-sm text-faint">
          Espacio privado del grupo. Las cuentas nuevas las aprueba un administrador.
        </p>
        <p
          aria-hidden="true"
          className="wdth-expanded pointer-events-none mt-6 -mb-[0.24em] text-[clamp(3.25rem,13.4vw,15rem)] leading-[0.8] font-[800] tracking-[-0.035em] text-raised select-none"
        >
          TRADELAB
        </p>
      </footer>
    </div>
  );
}
