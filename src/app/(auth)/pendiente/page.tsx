import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/session";
import { signOut } from "@/app/(auth)/actions";
import { Skeleton } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "Acceso pendiente" };

export default function PendingPage() {
  return (
    <Suspense fallback={<Skeleton className="h-40 w-full" />}>
      <PendingStatus />
    </Suspense>
  );
}

async function PendingStatus() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (profile.status === "active") redirect("/");

  const disabled = profile.status === "disabled";

  return (
    <div className="flex flex-col gap-4">
      <h1 className="wdth-wide text-2xl font-[650] tracking-[-0.015em]">
        {disabled ? "Acceso desactivado" : "Falta la aprobación"}
      </h1>
      {disabled ? (
        <p className="text-muted">
          Un administrador desactivó tu acceso. Tus datos se conservan; pedile que lo reactive si corresponde.
        </p>
      ) : (
        <p className="text-muted">
          Tu cuenta está creada como <span className="text-chalk">@{profile.username}</span>. Un administrador
          tiene que aprobarla antes de que puedas ver el journal del grupo. Avisale y volvé a entrar después.
        </p>
      )}
      <form action={signOut}>
        <SubmitButton variant="secondary">Salir</SubmitButton>
      </form>
    </div>
  );
}
