import Decimal from "decimal.js";
import Link from "next/link";
import { Suspense } from "react";
import { AdminForbidden } from "@/components/admin-forbidden";
import { LogoutButton } from "@/components/logout-button";
import { countNewOnlineOrders } from "@/lib/admin-orders";
import { requirePageRole } from "@/lib/dal";
import { formatKg } from "@/lib/format";
import { listAdminStocks } from "@/lib/stocks";

const MAX_LOW_STOCK_SHOWN = 5;

async function AdminContent() {
  const access = await requirePageRole(["admin"]);

  if (!access.authorized) {
    return <AdminForbidden />;
  }

  const [newOrderCount, { items: lowStocks }] = await Promise.all([
    countNewOnlineOrders(),
    listAdminStocks({ lowOnly: true }),
  ]);
  const shownLowStocks = [...lowStocks]
    .sort((a, b) => new Decimal(a.qtyKg).comparedTo(b.qtyKg))
    .slice(0, MAX_LOW_STOCK_SHOWN);
  const hiddenLowStockCount = lowStocks.length - shownLowStocks.length;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] px-6 py-5 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold text-[#4A2E1B]">
            Admin Toko Telur Bu Cinta
          </h1>
          <p className="mt-1 text-sm text-[#7A5436]">
            Kelola pesanan online, katalog produk, stok, dan pengaturan toko.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/admin/pesanan"
            className="inline-flex items-center gap-2 rounded-xl bg-[#4A2E1B] px-4 py-2 text-sm font-semibold text-[#FBF5EC] transition-colors hover:bg-[#3A2314]"
          >
            <span>Pesanan Online</span>
            {newOrderCount > 0 ? (
              <span className="rounded-full bg-[#F5E6CC] px-2 py-0.5 text-xs font-bold text-[#4A2E1B] tabular-nums">
                {newOrderCount} baru
              </span>
            ) : null}
          </Link>
          <Link
            href="/admin/produk"
            className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
          >
            Kelola Produk
          </Link>
          <Link
            href="/admin/stok"
            className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
          >
            Kelola Stok
          </Link>
          <Link
            href="/admin/laporan"
            className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
          >
            Laporan Penjualan
          </Link>
          <Link
            href="/admin/pengaturan"
            className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
          >
            Pengaturan
          </Link>
          <LogoutButton />
        </div>
      </header>

      <section className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#7A5436]">
              Pesanan Masuk
            </p>
            <p className="mt-1 text-lg font-bold text-[#4A2E1B]">
              {newOrderCount > 0
                ? `${newOrderCount} pesanan baru menunggu ditindaklanjuti`
                : "Belum ada pesanan baru yang menunggu"}
            </p>
          </div>
          <Link
            href="/admin/pesanan"
            className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
          >
            Buka Daftar Pesanan
          </Link>
        </div>
      </section>

      <section
        className={`rounded-2xl border p-5 shadow-sm ${
          lowStocks.length > 0
            ? "border-amber-300 bg-amber-50"
            : "border-[#E5D5BE] bg-[#FFFDF9]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#7A5436]">
              Stok Sedikit
            </p>
            <p className="mt-1 text-lg font-bold text-[#4A2E1B]">
              {lowStocks.length > 0
                ? `${lowStocks.length} produk perlu ditambah stoknya`
                : "Stok semua produk aktif masih cukup"}
            </p>
          </div>
          <Link
            href="/admin/stok"
            className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
          >
            Buka Kelola Stok
          </Link>
        </div>
        {shownLowStocks.length > 0 ? (
          <ul className="mt-4 divide-y divide-amber-200 border-t border-amber-200 text-sm text-[#3B2415]">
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
              <li className="py-2 text-[#7A5436]">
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
        <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-6 py-10 text-sm text-[#7A5436]">
          Memeriksa sesi...
        </main>
      }
    >
      <AdminContent />
    </Suspense>
  );
}
