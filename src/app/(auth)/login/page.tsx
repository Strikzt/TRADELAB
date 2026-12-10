import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/forms";

export const metadata: Metadata = { title: "Ingresar" };

export default function LoginPage() {
  return (
    <>
      <h1 className="wdth-wide mb-6 text-2xl font-[650] tracking-[-0.015em]">Ingresar</h1>
      <Suspense>
        <LoginForm />
      </Suspense>
    </>
  );
}
