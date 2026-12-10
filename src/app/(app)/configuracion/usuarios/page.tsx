import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Avatar, Badge, EmptyState, PageSkeleton, Panel, PanelHeader } from "@/components/ui/misc";
import { ActionButton, ConfirmAction } from "@/components/ui/action";
import { InviteForm } from "@/components/settings/invite-form";
import { deleteUser, revokeInvitation, setUserRole, setUserStatus } from "./actions";
import { formatDate, formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Usuarios" };

export default function UsersPage() {
  return (
    <Suspense fallback={<PageSkeleton rows={6} />}>
      <Users />
    </Suspense>
  );
}

async function Users() {
  const me = await requireAdmin();
  const supabase = await createClient();
  const [{ data: profiles, error }, { data: invitations }, { data: trades }] = await Promise.all([
    supabase.from("profiles").select("*").order("created_at"),
    supabase
      .from("invitations")
      .select("*")
      .is("accepted_at", null)
      .is("revoked_at", null)
      .order("created_at", { ascending: false }),
    supabase.from("trades").select("user_id"),
  ]);

  if (error) return <p className="text-loss">No se pudieron cargar los usuarios. Recargá la página.</p>;

  const tradesByUser = new Map<string, number>();
  for (const t of trades ?? []) tradesByUser.set(t.user_id, (tradesByUser.get(t.user_id) ?? 0) + 1);

  const pending = (profiles ?? []).filter((p) => p.status === "pending");
  const members = (profiles ?? []).filter((p) => p.status !== "pending");
  const tz = me.timezone;

  return (
    <div className="flex flex-col gap-6">
      <Panel>
        <PanelHeader
          title="Esperando aprobación"
          description="Se registraron solos. Hasta que los apruebes no ven ningún dato del grupo."
        />
        {pending.length === 0 ? (
          <EmptyState title="Nadie esperando">
            Cuando alguien se registre en la página de registro, aparece acá.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {pending.map((p) => (
              <li key={p.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={p.full_name} path={p.avatar_path} size={32} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {p.full_name} <span className="font-normal text-faint">@{p.username}</span>
                    </span>
                    <span className="block truncate text-sm text-muted">
                      {p.email}, registrado el {formatDateTime(p.created_at, tz)}
                    </span>
                  </span>
                </span>
                <span className="flex gap-2">
                  <ActionButton variant="primary" size="sm" action={setUserStatus} payload={{ id: p.id, status: "active" }}>
                    Aprobar
                  </ActionButton>
                  <ConfirmAction
                    action={deleteUser}
                    payload={{ id: p.id }}
                    trigger="Rechazar"
                    triggerVariant="secondary"
                    title={`¿Rechazar a ${p.full_name}?`}
                    description={`Se elimina el registro de ${p.email}. Si era un error, puede volver a registrarse.`}
                    confirmLabel="Rechazar y eliminar"
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel className="overflow-hidden">
        <PanelHeader title="Miembros" description="Los admins gestionan usuarios, instrumentos y estrategias, y pueden editar operaciones de otros." />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left">
            <thead className="border-b border-line text-sm text-faint">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-normal">Usuario</th>
                <th scope="col" className="px-4 py-2.5 font-normal">Rol</th>
                <th scope="col" className="px-4 py-2.5 font-normal">Estado</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Operaciones</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Alta</th>
                <th scope="col" className="px-4 py-2.5"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {members.map((p) => {
                const isMe = p.id === me.id;
                const tradeCount = tradesByUser.get(p.id) ?? 0;
                return (
                  <tr key={p.id} className={p.status === "disabled" ? "text-muted" : "hover:bg-hover/60"}>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-3">
                        <Avatar name={p.full_name} path={p.avatar_path} size={28} />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">
                            {p.full_name}
                            {isMe && <span className="text-faint"> (vos)</span>}
                          </span>
                          <span className="block truncate text-sm text-faint">{p.email}</span>
                        </span>
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {p.role === "admin" ? <Badge tone="outline">Admin</Badge> : <span className="text-muted">Miembro</span>}
                    </td>
                    <td className="px-4 py-3">
                      {p.status === "active" ? <Badge tone="profit">Activo</Badge> : <Badge tone="loss">Sin acceso</Badge>}
                    </td>
                    <td className="px-4 py-3 text-right num">{tradeCount}</td>
                    <td className="px-4 py-3 text-right text-muted num">{formatDate(p.joined_at, tz)}</td>
                    <td className="px-2 py-2">
                      {!isMe && (
                        <div className="flex justify-end gap-1">
                          <ActionButton
                            variant="ghost"
                            size="sm"
                            action={setUserRole}
                            payload={{ id: p.id, role: p.role === "admin" ? "member" : "admin" }}
                          >
                            {p.role === "admin" ? "Quitar admin" : "Hacer admin"}
                          </ActionButton>
                          {p.status === "active" ? (
                            <ConfirmAction
                              action={setUserStatus}
                              payload={{ id: p.id, status: "disabled" }}
                              trigger="Desactivar"
                              title={`¿Desactivar a ${p.full_name}?`}
                              description="Pierde el acceso de inmediato. Sus operaciones quedan en el historial del grupo y podés reactivarlo cuando quieras."
                              confirmLabel="Desactivar"
                            />
                          ) : (
                            <ActionButton variant="ghost" size="sm" action={setUserStatus} payload={{ id: p.id, status: "active" }}>
                              Reactivar
                            </ActionButton>
                          )}
                          {tradeCount === 0 && (
                            <ConfirmAction
                              action={deleteUser}
                              payload={{ id: p.id }}
                              trigger="Eliminar"
                              title={`¿Eliminar a ${p.full_name}?`}
                              description="Se borran su usuario, su perfil y sus cuentas vacías. No se puede deshacer."
                              confirmLabel="Eliminar usuario"
                            />
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel>
        <PanelHeader
          title="Emails pre-aprobados"
          description="Quien se registre con uno de estos emails entra con acceso directo, sin esperar aprobación."
        />
        <div className="border-b border-line p-4">
          <InviteForm />
        </div>
        {invitations?.length ? (
          <ul className="divide-y divide-line">
            {invitations.map((inv) => (
              <li key={inv.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1 truncate">{inv.email}</span>
                <Badge tone={inv.role === "admin" ? "outline" : "neutral"}>{inv.role === "admin" ? "Admin" : "Miembro"}</Badge>
                <span className="hidden text-sm text-faint sm:inline num">{formatDate(inv.created_at, tz)}</span>
                <ActionButton variant="ghost" size="sm" action={revokeInvitation} payload={{ id: inv.id }}>
                  Revocar
                </ActionButton>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-4 text-sm text-muted">No hay emails pre-aprobados pendientes de registro.</p>
        )}
      </Panel>
    </div>
  );
}
