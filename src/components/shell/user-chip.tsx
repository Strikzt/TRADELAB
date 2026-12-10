import { LogOut } from "lucide-react";
import { requireMember } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/(auth)/actions";
import { Avatar, Badge, Skeleton } from "@/components/ui/misc";

/** Usuario actual en la barra lateral. También funciona como guardia de acceso. */
export async function UserChip() {
  const profile = await requireMember();
  return (
    <div className="flex items-center gap-2.5 rounded-md px-1.5 py-1">
      <Avatar name={profile.full_name} path={profile.avatar_path} size={28} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{profile.full_name}</p>
        <p className="truncate text-xs text-faint">@{profile.username}</p>
      </div>
      <form action={signOut}>
        <button
          type="submit"
          className="inline-flex size-8 items-center justify-center rounded-md text-faint hover:bg-hover hover:text-chalk"
          aria-label="Salir"
          title="Salir"
        >
          <LogOut className="size-4" />
        </button>
      </form>
    </div>
  );
}

export function UserChipSkeleton() {
  return (
    <div className="flex items-center gap-2.5 px-1.5 py-1">
      <Skeleton className="size-7 rounded-full" />
      <div className="flex flex-1 flex-col gap-1">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-2.5 w-16" />
      </div>
    </div>
  );
}

/** Cantidad de usuarios esperando aprobación (solo admins). */
export async function PendingApprovalsBadge() {
  const profile = await requireMember();
  if (profile.role !== "admin") return null;
  const supabase = await createClient();
  const { count } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  if (!count) return null;
  return (
    <Badge tone="caution" className="num">
      {count}
    </Badge>
  );
}
