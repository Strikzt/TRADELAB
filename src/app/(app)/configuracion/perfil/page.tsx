import type { Metadata } from "next";
import { Suspense } from "react";
import { requireMember } from "@/lib/auth/session";
import { PageSkeleton, Panel, PanelHeader } from "@/components/ui/misc";
import { AvatarUploader, ProfileForm } from "@/components/settings/profile-form";
import { formatDate, utcOffsetLabel } from "@/lib/format";

export const metadata: Metadata = { title: "Perfil" };

export default function ProfilePage() {
  return (
    <Suspense fallback={<PageSkeleton rows={4} />}>
      <Profile />
    </Suspense>
  );
}

function timezoneOptions() {
  const now = new Date();
  return Intl.supportedValuesOf("timeZone").map((tz) => ({
    value: tz,
    label: `${tz.replace(/_/g, " ")} (${utcOffsetLabel(tz, now)})`,
  }));
}

async function Profile() {
  const me = await requireMember();
  const prefs = (me.preferences ?? {}) as Record<string, unknown>;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Panel>
        <PanelHeader title="Foto" />
        <div className="p-4">
          <AvatarUploader userId={me.id} name={me.full_name} path={me.avatar_path} />
        </div>
      </Panel>
      <Panel>
        <PanelHeader
          title="Datos personales"
          description={`${me.role === "admin" ? "Administrador" : "Miembro"} desde el ${formatDate(me.joined_at, me.timezone)}`}
        />
        <div className="p-4">
          <ProfileForm
            profile={{
              id: me.id,
              full_name: me.full_name,
              username: me.username,
              email: me.email,
              timezone: me.timezone,
              avatar_path: me.avatar_path,
              week_start: prefs.week_start === "sunday" ? "sunday" : "monday",
              pnl_display: prefs.pnl_display === "r" ? "r" : "usd",
            }}
            timezones={timezoneOptions()}
          />
        </div>
      </Panel>
    </div>
  );
}
