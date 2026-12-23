import { Suspense } from "react";
import { AdminForbidden } from "@/components/admin-forbidden";
import { AdminOrdersManager } from "@/components/admin-orders-manager";
import {
  countNewOnlineOrders,
  countRefundDueOrders,
  listAdminOrderPage,
} from "@/lib/admin-orders";
import { StaffPageHeader } from "@/components/staff-page-header";
import { requirePageRole } from "@/lib/dal";
import { expireOverdueOrdersOnVisit } from "@/lib/order-expiry";
import { ADMIN_ORDER_PAGE_SIZE } from "@/lib/validation/admin-order";

async function AdminOrdersContent() {
  const access = await requirePageRole(["admin"]);

  if (!access.authorized) {
    return <AdminForbidden />;
  }

  await expireOverdueOrdersOnVisit();
  const [{ orders: initialOrders, hasMore }, initialNewCount, initialRefundDueCount] = await Promise.all([
    listAdminOrderPage({ limit: ADMIN_ORDER_PAGE_SIZE }),
    countNewOnlineOrders(),
    countRefundDueOrders(),
  ]);

  return (
    <main className="flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
      <StaffPageHeader
        eyebrow="Admin toko"
        title="Pesanan Online"
        description="Tindak lanjuti pesanan pelanggan dari website."
      />

      <AdminOrdersManager
        initialOrders={initialOrders}
        initialNewCount={initialNewCount}
        initialRefundDueCount={initialRefundDueCount}
        initialHasMore={hasMore}
      />
    </main>
  );
}

export default function AdminOrdersPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-6 py-10 text-sm text-muted">
          Memuat daftar pesanan...
        </main>
      }
    >
      <AdminOrdersContent />
    </Suspense>
  );
}
