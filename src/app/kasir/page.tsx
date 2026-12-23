import { Suspense } from "react";
import { KasirPos } from "@/components/kasir-pos";
import { StaffPageHeader } from "@/components/staff-page-header";
import { requirePageRole } from "@/lib/dal";
import { listPosActiveProducts } from "@/lib/pos";

async function CashierContent() {
  const access = await requirePageRole(["cashier", "admin"]);
  const initialProducts = await listPosActiveProducts();

  return (
    <main className="flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
      <StaffPageHeader
        eyebrow={`Kasir aktif: ${access.user.name}`}
        title="Kasir"
        description="Pilih produk, masukkan berat belanja, lalu terima uang pembayaran."
      />

      <KasirPos initialProducts={initialProducts} />
    </main>
  );
}

export default function CashierPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-6 py-10 text-sm text-muted">
          Memeriksa sesi...
        </main>
      }
    >
      <CashierContent />
    </Suspense>
  );
}
