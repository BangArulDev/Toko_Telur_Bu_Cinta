import Link from "next/link";
import { Suspense } from "react";
import { AdminForbidden } from "@/components/admin-forbidden";
import { LogoutButton } from "@/components/logout-button";
import { countNewOnlineOrders } from "@/lib/admin-orders";
import { requirePageRole } from "@/lib/dal";

async function AdminContent() {
  const access = await requirePageRole(["admin"]);

  if (!access.authorized) {
    return <AdminForbidden />;
  }

  const newOrderCount = await countNewOnlineOrders();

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
