import Link from "next/link";
import { Suspense } from "react";
import { AdminForbidden } from "@/components/admin-forbidden";
import { LogoutButton } from "@/components/logout-button";
import { requirePageRole } from "@/lib/dal";
import { formatDateTimeJakarta, formatRupiah, formatTimeJakarta } from "@/lib/format";
import { listPosTransactionHistory } from "@/lib/pos";

async function CashierHistoryContent() {
  const access = await requirePageRole(["cashier", "admin"]);
  if (!access.authorized) {
    return <AdminForbidden />;
  }

  const isAdmin = access.user.role === "admin";
  const transactions = await listPosTransactionHistory({ role: access.user.role });

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] px-5 py-4 shadow-sm sm:px-6 sm:py-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#7A5436]">
            {isAdmin ? "Admin · Semua Transaksi" : "Kasir · Hari Ini"}
          </p>
          <h1 className="mt-0.5 text-xl font-bold text-[#4A2E1B] sm:text-2xl">
            {isAdmin ? "Riwayat Transaksi Kasir" : "Riwayat Transaksi Hari Ini"}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/kasir"
            className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
          >
            Kembali ke Kasir
          </Link>
          <LogoutButton />
        </div>
      </header>

      <section className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-4 shadow-sm sm:p-6">
        {transactions.length === 0 ? (
          <p className="py-10 text-center text-sm text-[#7A5436]">
            {isAdmin
              ? "Belum ada transaksi kasir."
              : "Belum ada transaksi kasir hari ini."}
          </p>
        ) : (
          <>
            <div className="space-y-3 sm:hidden">
              {transactions.map((trx) => (
                <article
                  key={trx.id}
                  className="flex flex-col gap-3 rounded-xl border border-[#EFE3D0] bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-sm font-bold text-[#3B2415]">
                        {trx.trxNo}
                      </p>
                      <p className="mt-0.5 text-xs text-[#7A5436]">
                        {isAdmin
                          ? formatDateTimeJakarta(trx.soldAt)
                          : formatTimeJakarta(trx.soldAt)}
                      </p>
                    </div>
                    <p className="font-mono text-sm font-bold tabular-nums text-[#4A2E1B]">
                      {formatRupiah(trx.total)}
                    </p>
                  </div>
                  <Link
                    href={`/kasir/struk/${encodeURIComponent(trx.trxNo)}`}
                    className="inline-flex w-full items-center justify-center rounded-xl bg-[#4A2E1B] px-3.5 py-2 text-xs font-semibold text-[#FBF5EC] transition-colors hover:bg-[#3A2314]"
                  >
                    Lihat struk
                  </Link>
                </article>
              ))}
            </div>

            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EFE3D0] text-xs font-semibold uppercase tracking-wide text-[#7A5436]">
                    <th className="py-3 pr-4">Nomor</th>
                    <th className="py-3 pr-4">
                      {isAdmin ? "Tanggal & Jam" : "Jam"}
                    </th>
                    <th className="py-3 pr-4 text-right">Total</th>
                    <th className="py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1E6D6]">
                  {transactions.map((trx) => (
                    <tr key={trx.id} className="hover:bg-[#FAF4EA]">
                      <td className="py-3 pr-4 font-mono font-semibold text-[#3B2415]">
                        {trx.trxNo}
                      </td>
                      <td className="py-3 pr-4 text-[#5C3D26]">
                        {isAdmin
                          ? formatDateTimeJakarta(trx.soldAt)
                          : formatTimeJakarta(trx.soldAt)}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono font-bold tabular-nums text-[#4A2E1B]">
                        {formatRupiah(trx.total)}
                      </td>
                      <td className="py-3 text-right">
                        <Link
                          href={`/kasir/struk/${encodeURIComponent(trx.trxNo)}`}
                          className="inline-flex items-center rounded-xl bg-[#4A2E1B] px-3.5 py-1.5 text-xs font-semibold text-[#FBF5EC] transition-colors hover:bg-[#3A2314]"
                        >
                          Lihat struk
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </main>
  );
}

export default function CashierHistoryPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center px-4 py-10 text-sm text-[#7A5436]">
          Memuat riwayat transaksi...
        </main>
      }
    >
      <CashierHistoryContent />
    </Suspense>
  );
}
