import { Suspense } from "react";
import { AdminForbidden } from "@/components/admin-forbidden";
import { AdminProductsManager } from "@/components/admin-products-manager";
import { StaffPageHeader } from "@/components/staff-page-header";
import { requirePageRole } from "@/lib/dal";
import { listAdminProducts } from "@/lib/products";
import { getLowStockThresholdKg } from "@/lib/stocks";

async function AdminProductsContent() {
  const access = await requirePageRole(["admin"]);

  if (!access.authorized) {
    return <AdminForbidden />;
  }

  const [initialProducts, globalThreshold] = await Promise.all([
    listAdminProducts(),
    getLowStockThresholdKg(),
  ]);

  return (
    <main className="flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
      <StaffPageHeader
        eyebrow="Katalog toko"
        title="Kelola Produk"
        description="Atur nama, harga, dan status produk yang dijual."
      />

      <AdminProductsManager
        initialProducts={initialProducts}
        globalThresholdKg={globalThreshold.toFixed(2)}
      />
    </main>
  );
}

export default function AdminProductsPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-6 py-10 text-sm text-muted">
          Memuat daftar produk...
        </main>
      }
    >
      <AdminProductsContent />
    </Suspense>
  );
}
