import Link from "next/link";
import { Suspense } from "react";
import { AdminForbidden } from "@/components/admin-forbidden";
import { StaffPageHeader } from "@/components/staff-page-header";
import { requirePageRole } from "@/lib/dal";
import { formatDateTimeJakarta, formatRupiah, formatTimeJakarta } from "@/lib/format";
import { listPosTransactionHistory, MAX_HISTORY_ROWS } from "@/lib/pos";

async function CashierHistoryContent() {
  const access = await requirePageRole(["cashier", "admin"]);
  if (!access.authorized) {
    return <AdminForbidden />;
  }

  const isAdmin = access.user.role === "admin";
  const transactions = await listPosTransactionHistory({ role: access.user.role });

  return (
    <main className="flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
      <StaffPageHeader
        eyebrow={isAdmin ? "Admin · Semua transaksi" : "Kasir · Hari ini"}
        title={isAdmin ? "Riwayat Transaksi Kasir" : "Riwayat Transaksi Hari Ini"}
      />

      {isAdmin && transactions.length >= MAX_HISTORY_ROWS ? (
        <p className="text-sm text-muted">
          Menampilkan {MAX_HISTORY_ROWS} transaksi terbaru. Transaksi yang lebih
          lama bisa dibuka dari Laporan.
        </p>
      ) : null}

      <section className="rounded-xl border border-line bg-paper p-4 sm:p-6">
        {transactions.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">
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
                  className="flex flex-col gap-3 rounded-md border border-line bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-sm font-bold text-ink">
                        {trx.trxNo}
                        {trx.isVoid ? (
                          <span className="ml-2 rounded-full bg-danger-soft px-2 py-0.5 font-sans text-xs font-semibold text-danger">
                            Dibatalkan
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {isAdmin
                          ? formatDateTimeJakarta(trx.soldAt)
                          : formatTimeJakarta(trx.soldAt)}
                      </p>
                    </div>
                    <p className="font-mono text-sm font-bold tabular-nums text-primary">
                      {formatRupiah(trx.total)}
                    </p>
                  </div>
                  <Link
                    href={`/kasir/struk/${encodeURIComponent(trx.trxNo)}`}
                    className="inline-flex w-full items-center justify-center rounded-md bg-primary px-3.5 py-2 text-xs font-semibold text-cream transition-colors hover:bg-primary-hover"
                  >
                    Lihat struk
                  </Link>
                </article>
              ))}
            </div>

            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs font-semibold text-muted">
                    <th className="py-3 pr-4">Nomor</th>
                    <th className="py-3 pr-4">
                      {isAdmin ? "Tanggal & Jam" : "Jam"}
                    </th>
                    <th className="py-3 pr-4 text-right">Total</th>
                    <th className="py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {transactions.map((trx) => (
                    <tr key={trx.id} className="hover:bg-tint">
                      <td className="py-3 pr-4 font-mono font-semibold text-ink">
                        {trx.trxNo}
                        {trx.isVoid ? (
                          <span className="ml-2 rounded-full bg-danger-soft px-2 py-0.5 font-sans text-xs font-semibold text-danger">
                            Dibatalkan
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3 pr-4 text-soft">
                        {isAdmin
                          ? formatDateTimeJakarta(trx.soldAt)
                          : formatTimeJakarta(trx.soldAt)}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono font-bold tabular-nums text-primary">
                        {formatRupiah(trx.total)}
                      </td>
                      <td className="py-3 text-right">
                        <Link
                          href={`/kasir/struk/${encodeURIComponent(trx.trxNo)}`}
                          className="inline-flex items-center rounded-md bg-primary px-3.5 py-1.5 text-xs font-semibold text-cream transition-colors hover:bg-primary-hover"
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
        <main className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center px-4 py-10 text-sm text-muted">
          Memuat riwayat transaksi...
        </main>
      }
    >
      <CashierHistoryContent />
    </Suspense>
  );
}
