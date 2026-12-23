import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminForbidden } from "@/components/admin-forbidden";
import { PrintReceiptButton } from "@/components/print-receipt-button";
import { VoidTransactionForm } from "@/components/void-transaction-form";
import { requirePageRole } from "@/lib/dal";
import {
  formatDateTimeJakarta,
  formatKgValue,
  formatRupiah,
  formatRupiahUpToTwoDecimals,
  formatSignedRupiahUpToTwoDecimals,
} from "@/lib/format";
import { getPosReceiptByTrxNo } from "@/lib/pos";

async function ReceiptContent({
  params,
}: {
  params: Promise<{ trxNo: string }>;
}) {
  const access = await requirePageRole(["cashier", "admin"]);
  if (!access.authorized) {
    return <AdminForbidden />;
  }

  const { trxNo } = await params;
  let decodedTrxNo = trxNo;
  try {
    decodedTrxNo = decodeURIComponent(trxNo);
  } catch {
    decodedTrxNo = trxNo;
  }

  const receipt = await getPosReceiptByTrxNo(decodedTrxNo);
  if (!receipt) {
    notFound();
  }

  const hasStoreHeader = Boolean(
    receipt.store.name || receipt.store.address || receipt.store.phone,
  );

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 sm:py-8">
      <nav
        aria-label="Menu struk"
        className="print:hidden flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper px-4 py-3.5 sm:px-5"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/kasir"
            className="rounded-md border border-edge bg-white px-3.5 py-2 text-sm font-semibold text-primary transition-colors hover:bg-sage"
          >
            Kembali ke Kasir
          </Link>
          <Link
            href="/kasir/riwayat"
            className="rounded-md border border-edge bg-white px-3.5 py-2 text-sm font-semibold text-primary transition-colors hover:bg-sage"
          >
            Riwayat
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PrintReceiptButton />
        </div>
      </nav>

      <article className="mx-auto w-full max-w-md rounded-xl border border-line bg-white p-5 text-ink sm:p-7">
        {receipt.status === "void" ? (
          <p className="mb-4 rounded-md border border-danger-line bg-danger-soft px-3 py-2 text-center text-sm font-bold text-danger">
            DIBATALKAN
            {receipt.voidReason ? (
              <span className="block font-normal">{receipt.voidReason}</span>
            ) : null}
          </p>
        ) : null}
        {hasStoreHeader ? (
          <header className="border-b border-dashed border-edge pb-4 text-center">
            {receipt.store.name ? (
              <h1 className="text-lg font-serif font-medium text-primary">
                {receipt.store.name}
              </h1>
            ) : null}
            {receipt.store.address ? (
              <p className="mt-1 text-xs text-soft">
                {receipt.store.address}
              </p>
            ) : null}
            {receipt.store.phone ? (
              <p className="mt-0.5 text-xs text-soft">
                Telp: {receipt.store.phone}
              </p>
            ) : null}
          </header>
        ) : null}

        <dl
          className={`space-y-1.5 border-b border-dashed border-edge pb-4 text-xs sm:text-sm ${
            hasStoreHeader ? "pt-4" : ""
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <dt className="text-muted">No. Transaksi</dt>
            <dd className="text-right font-mono font-semibold text-ink">
              {receipt.trxNo}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="text-muted">Tanggal &amp; Jam</dt>
            <dd className="text-right font-medium text-ink">
              {formatDateTimeJakarta(receipt.soldAt)}
            </dd>
          </div>
          <div className="flex items-start justify-between gap-3">
            <dt className="text-muted">Kasir</dt>
            <dd className="text-right font-medium text-ink">
              {receipt.cashierName || "-"}
            </dd>
          </div>
        </dl>

        <section
          aria-label="Daftar barang"
          className="border-b border-dashed border-edge py-4"
        >
          <ul className="space-y-3">
            {receipt.items.map((item) => (
              <li key={item.id} className="text-sm">
                <p className="font-semibold text-ink">
                  {item.productName}
                </p>
                <div className="mt-0.5 flex items-baseline justify-between gap-3 text-xs text-soft sm:text-sm">
                  <span>
                    {formatKgValue(item.qtyKg)} kg x {formatRupiah(item.unitPrice)}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-ink">
                    {formatRupiahUpToTwoDecimals(item.lineTotal)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <dl className="space-y-2 pt-4 text-sm">
          {receipt.hasRoundingDiff ? (
            <>
              <div className="flex items-center justify-between gap-3 text-xs text-soft sm:text-sm">
                <dt>Subtotal</dt>
                <dd className="font-mono tabular-nums">
                  {formatRupiahUpToTwoDecimals(receipt.rawItemsSum)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 text-xs text-soft sm:text-sm">
                <dt>Pembulatan</dt>
                <dd className="font-mono tabular-nums">
                  {formatSignedRupiahUpToTwoDecimals(receipt.roundingDiff)}
                </dd>
              </div>
            </>
          ) : null}

          <div className="flex items-center justify-between gap-3 border-t border-dashed border-edge pt-2 text-base font-bold text-primary">
            <dt>TOTAL</dt>
            <dd className="font-mono tabular-nums">
              {formatRupiah(receipt.total)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 text-sm text-ink">
            <dt className="text-soft">Uang bayar</dt>
            <dd className="font-mono font-medium tabular-nums">
              {formatRupiah(receipt.paidAmount)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 text-sm font-semibold text-ink">
            <dt>Kembalian</dt>
            <dd className="font-mono tabular-nums">
              {formatRupiah(receipt.changeAmount)}
            </dd>
          </div>
        </dl>
      </article>

      {access.user.role === "admin" &&
      receipt.source === "pos" &&
      receipt.status === "completed" ? (
        <VoidTransactionForm trxNo={receipt.trxNo} />
      ) : null}
    </main>
  );
}

export default function ReceiptPage({
  params,
}: {
  params: Promise<{ trxNo: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-2xl flex-1 items-center justify-center px-4 py-10 text-sm text-muted">
          Memuat struk transaksi...
        </main>
      }
    >
      <ReceiptContent params={params} />
    </Suspense>
  );
}
