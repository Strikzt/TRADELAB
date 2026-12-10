import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-start justify-center gap-4 px-6 sm:px-16">
      <Logo />
      <h1 className="wdth-expanded text-3xl font-[700] tracking-[-0.02em]">Esta página no existe</h1>
      <p className="max-w-[52ch] text-muted">Puede que el enlace esté mal escrito o que el módulo todavía no esté construido.</p>
      <Link href="/" className="rounded-md bg-chalk px-3.5 py-2 font-medium text-black hover:bg-white">
        Ir al inicio
      </Link>
    </main>
  );
}
