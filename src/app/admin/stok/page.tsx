import { Suspense } from "react";
import { AdminForbidden } from "@/components/admin-forbidden";
import { AdminStockManager } from "@/components/admin-stock-manager";
import { StaffPageHeader } from "@/components/staff-page-header";
import { requirePageRole } from "@/lib/dal";
import { listAdminStocks } from "@/lib/stocks";

async function AdminStockContent() {
  const access = await requirePageRole(["admin"]);

  if (!access.authorized) {
    return <AdminForbidden />;
  }

  const { items, globalThresholdKg } = await listAdminStocks();

  return (
    <main className="flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
      <StaffPageHeader
        eyebrow="Persediaan"
        title="Kelola Stok"
        description="Catat stok masuk dan sesuaikan stok dengan jumlah di toko."
      />

      <AdminStockManager
        initialStocks={items}
        globalThresholdKg={globalThresholdKg}
      />
    </main>
  );
}

export default function AdminStockPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-6 py-10 text-sm text-muted">
          Memuat daftar stok...
        </main>
      }
    >
      <AdminStockContent />
    </Suspense>
  );
}
