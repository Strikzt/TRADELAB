import { Suspense } from "react";
import { Sidebar } from "@/components/shell/sidebar";
import { PendingApprovalsBadge, UserChip, UserChipSkeleton } from "@/components/shell/user-chip";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <Sidebar
        user={
          <Suspense fallback={<UserChipSkeleton />}>
            <UserChip />
          </Suspense>
        }
        settingsBadge={
          <Suspense fallback={null}>
            <PendingApprovalsBadge />
          </Suspense>
        }
      />
      <main className="min-w-0 flex-1 lg:py-2 lg:pr-2">
        <div className="min-h-full bg-panel lg:min-h-[calc(100dvh-1rem)] lg:rounded-lg lg:border lg:border-line">
          <div className="mx-auto w-full max-w-[1200px] px-4 py-6 sm:px-6 lg:px-10 lg:py-9">{children}</div>
        </div>
      </main>
    </div>
  );
}
