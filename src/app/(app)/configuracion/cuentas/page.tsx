import type { Metadata } from "next";
import { Suspense } from "react";
import { Archive, ArchiveRestore, Pencil, Trash2 } from "lucide-react";
import { requireMember } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Badge, EmptyState, PageSkeleton, Panel, PanelHeader } from "@/components/ui/misc";
import { ActionButton, ConfirmAction } from "@/components/ui/action";
import { ACCOUNT_TYPE_LABEL, AccountDialog } from "@/components/settings/account-form";
import { deleteAccount, setAccountActive } from "./actions";
import { formatDate, formatMoney } from "@/lib/format";

export const metadata: Metadata = { title: "Cuentas" };

export default function AccountsPage() {
  return (
    <Suspense fallback={<PageSkeleton rows={3} />}>
      <Accounts />
    </Suspense>
  );
}

async function Accounts() {
  const me = await requireMember();
  const supabase = await createClient();
  const { data: accounts, error } = await supabase
    .from("trading_accounts")
    .select("*")
    .eq("owner_id", me.id)
    .order("is_active", { ascending: false })
    .order("created_at");

  if (error) return <p className="text-loss">No se pudieron cargar tus cuentas. Recargá la página.</p>;

  return (
    <Panel className="overflow-hidden">
      <PanelHeader
        title="Tus cuentas de trading"
        description="El balance y el retorno % se calculan por cuenta. El grupo ve tus cuentas; solo vos y los admins las editan."
        actions={accounts?.length ? <AccountDialog /> : undefined}
      />
      {!accounts?.length ? (
        <EmptyState title="Todavía no tenés cuentas" action={<AccountDialog triggerVariant="primary" />}>
          Creá una por cada lugar donde operás: tu cuenta propia, cada evaluación o cuenta fondeada de prop firm, o una
          demo. Cada operación del journal va a quedar asociada a una de ellas.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead className="border-b border-line text-sm text-faint">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-normal">Cuenta</th>
                <th scope="col" className="px-4 py-2.5 font-normal">Tipo</th>
                <th scope="col" className="px-4 py-2.5 font-normal">Broker / plataforma</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Saldo inicial</th>
                <th scope="col" className="px-4 py-2.5 text-right font-normal">Apertura</th>
                <th scope="col" className="px-4 py-2.5"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {accounts.map((a) => (
                <tr key={a.id} className={a.is_active ? "hover:bg-hover/60" : "text-muted"}>
                  <td className="px-4 py-3">
                    <span className="font-medium">{a.name}</span>
                    {!a.is_active && <Badge className="ml-2">Archivada</Badge>}
                  </td>
                  <td className="px-4 py-3 text-muted">{ACCOUNT_TYPE_LABEL[a.account_type]}</td>
                  <td className="px-4 py-3 text-muted">
                    {[a.broker, a.platform].filter(Boolean).join(" / ") || "—"}
                  </td>
                  <td className="px-4 py-3 text-right num">{formatMoney(a.initial_balance, a.currency)}</td>
                  <td className="px-4 py-3 text-right text-muted num">
                    {a.opened_on ? formatDate(`${a.opened_on}T12:00:00Z`, "UTC") : "—"}
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex justify-end gap-0.5">
                      <AccountDialog
                        triggerVariant="ghost"
                        triggerLabel={`Editar ${a.name}`}
                        trigger={<Pencil className="size-4" aria-hidden="true" />}
                        initial={{
                          id: a.id,
                          name: a.name,
                          account_type: a.account_type,
                          broker: a.broker ?? "",
                          platform: a.platform ?? "",
                          initial_balance: a.initial_balance,
                          opened_on: a.opened_on ?? "",
                          notes: a.notes ?? "",
                        }}
                      />
                      <ActionButton
                        variant="ghost"
                        size="sm"
                        action={setAccountActive}
                        payload={{ id: a.id, active: !a.is_active }}
                        aria-label={a.is_active ? `Archivar ${a.name}` : `Reactivar ${a.name}`}
                        title={a.is_active ? "Archivar" : "Reactivar"}
                      >
                        {a.is_active ? <Archive className="size-4" /> : <ArchiveRestore className="size-4" />}
                      </ActionButton>
                      <ConfirmAction
                        action={deleteAccount}
                        payload={{ id: a.id }}
                        triggerLabel={`Eliminar ${a.name}`}
                        trigger={<Trash2 className="size-4" aria-hidden="true" />}
                        title={`¿Eliminar “${a.name}”?`}
                        description="Se borra la cuenta. Si ya tiene operaciones no se puede eliminar: archivala para conservar el historial."
                        confirmLabel="Eliminar cuenta"
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
