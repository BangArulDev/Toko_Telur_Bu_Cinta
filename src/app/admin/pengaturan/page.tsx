import { Suspense } from "react";
import { AdminForbidden } from "@/components/admin-forbidden";
import { AdminSettingsForm } from "@/components/admin-settings-form";
import { StaffPageHeader } from "@/components/staff-page-header";
import { getAdminStoreSettings } from "@/lib/admin-settings";
import { requirePageRole } from "@/lib/dal";

async function AdminSettingsContent() {
  const access = await requirePageRole(["admin"]);

  if (!access.authorized) {
    return <AdminForbidden />;
  }

  const initialSettings = await getAdminStoreSettings();

  return (
    <main className="flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
      <StaffPageHeader
        eyebrow="Admin toko"
        title="Pengaturan Toko"
        description="Atur profil toko, cara pembayaran, dan batas stok sedikit."
      />

      <AdminSettingsForm initialSettings={initialSettings} />
    </main>
  );
}

export default function AdminSettingsPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center px-6 py-10 text-sm text-muted">
          Memuat pengaturan toko...
        </main>
      }
    >
      <AdminSettingsContent />
    </Suspense>
  );
}
