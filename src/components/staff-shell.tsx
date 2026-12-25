import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { getVerifiedStaffSession } from "@/lib/dal";
import { Brand } from "./brand";
import { LogoutButton } from "./logout-button";
import { StaffNav } from "./staff-nav";

// Hanya mengatur tampilan menu. Hak akses tetap diperiksa di tiap halaman dan API.
async function StaffNavForSession() {
  const user = await getVerifiedStaffSession();
  return user ? <StaffNav role={user.role} /> : null;
}

export function StaffShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col lg:grid lg:grid-cols-[200px_minmax(0,1fr)] xl:grid-cols-[235px_minmax(0,1fr)] print:block">
      <aside className="grid grid-cols-[1fr_auto] items-center gap-4 border-b border-line bg-sidebar p-4 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:items-stretch lg:gap-5 lg:overflow-y-auto lg:border-r lg:border-b-0 lg:px-5 lg:py-6 print:hidden">
        <Brand />
        <div className="col-span-2 row-start-2 min-h-11 lg:shrink-0">
          <Suspense fallback={null}>
            <StaffNavForSession />
          </Suspense>
        </div>
        <div className="flex items-center gap-1 lg:mt-auto lg:flex-col lg:items-stretch">
          <Link
            href="/"
            className="rounded-md px-3 py-2.5 text-xs text-muted transition-colors hover:bg-sage hover:text-primary lg:px-4 lg:text-sm"
          >
            Buka toko
          </Link>
          <LogoutButton />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
