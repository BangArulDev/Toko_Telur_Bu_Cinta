import Link from "next/link";
import { Suspense } from "react";
import { AdminForbidden } from "@/components/admin-forbidden";
import { AdminSettingsForm } from "@/components/admin-settings-form";
import { LogoutButton } from "@/components/logout-button";
import { getAdminStoreSettings } from "@/lib/admin-settings";
import { requirePageRole } from "@/lib/dal";

async function AdminSettingsContent() {
  const access = await requirePageRole(["admin"]);

  if (!access.authorized) {
    return <AdminForbidden />;
  }

  const initialSettings = await getAdminStoreSettings();

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] px-6 py-5 shadow-sm">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#7A5436]">
            Admin Toko Telur Bu Cinta
          </p>
          <h1 className="mt-0.5 text-2xl font-bold text-[#4A2E1B]">
            Pengaturan Toko
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/admin"
            className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
          >
            Dasbor Admin
          </Link>
          <Link
            href="/admin/pesanan"
            className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
          >
            Pesanan Online
          </Link>
          <LogoutButton />
        </div>
      </header>

      <AdminSettingsForm initialSettings={initialSettings} />
    </main>
  );
}

export default function AdminSettingsPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center px-6 py-10 text-sm text-[#7A5436]">
          Memuat pengaturan toko...
        </main>
      }
    >
      <AdminSettingsContent />
    </Suspense>
  );
}
