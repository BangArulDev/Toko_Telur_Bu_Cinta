import { Suspense } from "react";
import { AdminForbidden } from "@/components/admin-forbidden";
import { AdminReportsView } from "@/components/admin-reports-view";
import { StaffPageHeader } from "@/components/staff-page-header";
import { requirePageRole } from "@/lib/dal";
import { getSalesReport } from "@/lib/reports";
import { resolveJakartaReportRange } from "@/lib/validation/report";

async function AdminReportsContent() {
  const access = await requirePageRole(["admin"]);

  if (!access.authorized) {
    return <AdminForbidden />;
  }

  const rangeRes = resolveJakartaReportRange({ preset: "today" });
  if (!rangeRes.ok) {
    throw new Error(rangeRes.message);
  }

  const initialReport = await getSalesReport({
    range: rangeRes.range,
    source: "all",
    page: 1,
    includeCharts: true,
  });

  return (
    <main className="flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
      <StaffPageHeader
        eyebrow="Penjualan dan laba"
        title="Laporan Penjualan"
        description="Lihat penjualan dan laba kotor pada rentang tanggal pilihan."
      />

      <AdminReportsView initialReport={initialReport} />
    </main>
  );
}

export default function AdminReportsPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-6 py-10 text-sm text-muted">
          Memuat laporan penjualan...
        </main>
      }
    >
      <AdminReportsContent />
    </Suspense>
  );
}
