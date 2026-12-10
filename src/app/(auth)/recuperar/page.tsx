import type { Metadata } from "next";
import { RecoverForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Recuperar contraseña" };

export default function RecoverPage() {
  return (
    <>
      <h1 className="wdth-wide text-2xl font-[650] tracking-[-0.015em]">Recuperar contraseña</h1>
      <p className="mt-1 mb-6 text-muted">Te enviamos un enlace para crear una contraseña nueva.</p>
      <RecoverForm />
    </>
  );
}
