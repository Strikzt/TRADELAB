import type { Metadata } from "next";
import { Suspense } from "react";
import { requireMember } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Avatar, Badge, PageHeader, PageSkeleton, Panel } from "@/components/ui/misc";
import { formatDate, utcOffsetLabel } from "@/lib/format";

export const metadata: Metadata = { title: "Miembros" };

export default function GroupPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Miembros"
        description="Todos ven las operaciones y estadísticas de todos. Cada operación queda firmada por quien la hizo."
      />
      <Suspense fallback={<PageSkeleton />}>
        <MemberTable />
      </Suspense>
    </div>
  );
}

async function MemberTable() {
  const me = await requireMember();
  const supabase = await createClient();
  const [{ data: members, error }, { data: accounts }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, username, avatar_path, role, timezone, joined_at")
      .eq("status", "active")
      .order("joined_at"),
    supabase.from("trading_accounts").select("owner_id, is_active"),
  ]);

  if (error) {
    return <p className="text-loss">No se pudo cargar el grupo. Recargá la página.</p>;
  }

  const accountsByOwner = new Map<string, number>();
  for (const a of accounts ?? []) {
    if (a.is_active) accountsByOwner.set(a.owner_id, (accountsByOwner.get(a.owner_id) ?? 0) + 1);
  }

  return (
    <Panel className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left">
          <thead className="border-b border-line text-sm text-faint">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-normal">Trader</th>
              <th scope="col" className="px-4 py-2.5 font-normal">Rol</th>
              <th scope="col" className="px-4 py-2.5 font-normal">Zona horaria</th>
              <th scope="col" className="px-4 py-2.5 text-right font-normal">Cuentas activas</th>
              <th scope="col" className="px-4 py-2.5 text-right font-normal">Miembro desde</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(members ?? []).map((m) => (
              <tr key={m.id} className="hover:bg-hover/60">
                <td className="px-4 py-3">
                  <span className="flex items-center gap-3">
                    <Avatar name={m.full_name} path={m.avatar_path} size={32} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {m.full_name}
                        {m.id === me.id && <span className="text-faint"> (vos)</span>}
                      </span>
                      <span className="block truncate text-sm text-faint">@{m.username}</span>
                    </span>
                  </span>
                </td>
                <td className="px-4 py-3">
                  {m.role === "admin" ? <Badge tone="outline">Admin</Badge> : <span className="text-muted">Miembro</span>}
                </td>
                <td className="px-4 py-3 text-muted">
                  {m.timezone.replace(/_/g, " ")} <span className="text-faint num">{utcOffsetLabel(m.timezone)}</span>
                </td>
                <td className="px-4 py-3 text-right num">{accountsByOwner.get(m.id) ?? 0}</td>
                <td className="px-4 py-3 text-right text-muted num">{formatDate(m.joined_at, me.timezone)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
