import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Crear cuenta" };

export default function RegisterPage() {
  return (
    <>
      <h1 className="wdth-wide text-2xl font-[650] tracking-[-0.015em]">Crear cuenta</h1>
      <p className="mt-1 mb-6 text-muted">Después de confirmar tu email, un administrador aprueba el acceso.</p>
      <RegisterForm />
    </>
  );
}
