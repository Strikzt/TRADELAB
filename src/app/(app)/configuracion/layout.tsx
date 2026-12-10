import { Suspense } from "react";
import { SettingsTabs } from "@/components/shell/settings-tabs";
import { getCurrentProfile } from "@/lib/auth/session";

export default function SettingsLayout({ children }: LayoutProps<"/configuracion">) {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 border-b border-line">
        <h1 className="wdth-wide text-2xl font-[650] tracking-[-0.015em]">Configuración</h1>
        <Suspense fallback={<SettingsTabs isAdmin={false} />}>
          <Tabs />
        </Suspense>
      </header>
      {children}
    </div>
  );
}

async function Tabs() {
  const profile = await getCurrentProfile();
  return <SettingsTabs isAdmin={profile?.role === "admin" && profile.status === "active"} />;
}
