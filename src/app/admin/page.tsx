import Decimal from "decimal.js";
import Link from "next/link";
import { Suspense } from "react";
import { AdminForbidden } from "@/components/admin-forbidden";
import { StaffPageHeader } from "@/components/staff-page-header";
import { countNewOnlineOrders } from "@/lib/admin-orders";
import { requirePageRole } from "@/lib/dal";
import { formatKg, formatRupiah } from "@/lib/format";
import { expireOverdueOrdersOnVisit } from "@/lib/order-expiry";
import { getTodaySalesSummary } from "@/lib/reports";
import { listAdminStocks } from "@/lib/stocks";

const MAX_LOW_STOCK_SHOWN = 5;

async function AdminContent() {
  const access = await requirePageRole(["admin"]);

  if (!access.authorized) {
    return <AdminForbidden />;
  }

  await expireOverdueOrdersOnVisit();
  const [newOrderCount, { items: lowStocks }, today] = await Promise.all([
    countNewOnlineOrders(),
    listAdminStocks({ lowOnly: true }),
    getTodaySalesSummary(),
  ]);
  const shownLowStocks = [...lowStocks]
    .sort((a, b) => new Decimal(a.qtyKg).comparedTo(b.qtyKg))
    .slice(0, MAX_LOW_STOCK_SHOWN);
  const hiddenLowStockCount = lowStocks.length - shownLowStocks.length;

  return (
    <main className="flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
      <StaffPageHeader
        eyebrow="Admin toko"
        title="Dasbor"
        description="Kelola pesanan online, katalog produk, stok, dan pengaturan toko."
      />

      <section className="rounded-xl border border-line bg-paper p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand">
            Penjualan Hari Ini
          </p>
          <Link
            href="/admin/laporan"
            className="rounded-md border border-edge bg-white px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-sage"
          >
            Buka Laporan
          </Link>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            ["Pendapatan", formatRupiah(today.revenue)],
            ["Laba kotor", formatRupiah(today.grossProfit)],
            ["Transaksi", String(today.transactionCount)],
            ["Telur terjual", formatKg(today.totalQtyKg)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="mt-0.5 text-lg font-bold text-primary tabular-nums">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-xl border border-line bg-paper p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand">
              Pesanan Masuk
            </p>
            <p className="mt-1 text-lg font-bold text-primary">
              {newOrderCount > 0
                ? `${newOrderCount} pesanan baru menunggu ditindaklanjuti`
                : "Belum ada pesanan baru yang menunggu"}
            </p>
          </div>
          <Link
            href="/admin/pesanan"
            className="rounded-md border border-edge bg-white px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-sage"
          >
            Buka Daftar Pesanan
          </Link>
        </div>
      </section>

      <section
        className={`rounded-xl border p-5 ${
          lowStocks.length > 0
            ? "border-amber-300 bg-amber-50"
            : "border-line bg-paper"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand">
              Stok Sedikit
            </p>
            <p className="mt-1 text-lg font-bold text-primary">
              {lowStocks.length > 0
                ? `${lowStocks.length} produk perlu ditambah stoknya`
                : "Stok semua produk aktif masih cukup"}
            </p>
          </div>
          <Link
            href="/admin/stok"
            className="rounded-md border border-edge bg-white px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-sage"
          >
            Buka Kelola Stok
          </Link>
        </div>
        {shownLowStocks.length > 0 ? (
          <ul className="mt-4 divide-y divide-amber-200 border-t border-amber-200 text-sm text-ink">
            {shownLowStocks.map((item) => (
              <li
                key={item.productId}
                className="flex items-center justify-between gap-3 py-2"
              >
                <span className="font-semibold">{item.name}</span>
                <span className="shrink-0 tabular-nums">
                  {new Decimal(item.qtyKg).isZero()
                    ? "Habis"
                    : `Sisa ${formatKg(item.qtyKg)}`}
                </span>
              </li>
            ))}
            {hiddenLowStockCount > 0 ? (
              <li className="py-2 text-muted">
                dan {hiddenLowStockCount} produk lainnya
              </li>
            ) : null}
          </ul>
        ) : null}
      </section>
    </main>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-6 py-10 text-sm text-muted">
          Memeriksa sesi...
        </main>
      }
    >
      <AdminContent />
    </Suspense>
  );
}
