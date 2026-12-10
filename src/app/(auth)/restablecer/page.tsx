import type { Metadata } from "next";
import { ResetForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Contraseña nueva" };

export default function ResetPage() {
  return (
    <>
      <h1 className="wdth-wide mb-6 text-2xl font-[650] tracking-[-0.015em]">Contraseña nueva</h1>
      <ResetForm />
    </>
  );
}
