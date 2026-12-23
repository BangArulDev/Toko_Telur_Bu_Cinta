"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  formatDateTimeJakarta,
  formatKgValue,
  formatRupiah,
  formatRupiahUpToTwoDecimals,
} from "@/lib/format";
import {
  LAST_ONLINE_ORDER_STORAGE_KEY,
  type OnlineOrderReceiptDto,
} from "@/lib/online-cart";

function subscribeSessionStorage(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

function getLastOrderSnapshot(): string {
  try {
    return window.sessionStorage.getItem(LAST_ONLINE_ORDER_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function getServerSnapshot(): string {
  return "__LOADING__";
}

function parseOrderSnapshot(raw: string): OnlineOrderReceiptDto | null {
  if (!raw || raw === "__LOADING__") return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.orderNo !== "string" || !record.orderNo) return null;
    return parsed as OnlineOrderReceiptDto;
  } catch {
    return null;
  }
}

export function PublicOrderReceived() {
  const rawSnapshot = useSyncExternalStore(
    subscribeSessionStorage,
    getLastOrderSnapshot,
    getServerSnapshot,
  );
  const ready = rawSnapshot !== "__LOADING__";
  const order = useMemo(() => parseOrderSnapshot(rawSnapshot), [rawSnapshot]);
  const [copied, setCopied] = useState(false);

  async function handleCopyOrderNo() {
    if (!order) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(order.orderNo);
      } else {
        const tempInput = document.createElement("input");
        tempInput.value = order.orderNo;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand("copy");
        document.body.removeChild(tempInput);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  if (!ready) {
    return (
      <div className="rounded-xl border border-line bg-paper p-8 text-center text-sm text-muted">
        Memuat ringkasan pesanan...
      </div>
    );
  }

  if (!order) {
    return (
      <section className="mx-auto w-full max-w-xl rounded-xl border border-line bg-paper p-8 text-center">
        <h1 className="text-xl font-serif font-medium text-primary">
          Belum Ada Pesanan Baru
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Ringkasan pesanan hanya tampil setelah Anda selesai membuat pesanan
          baru di perangkat ini. Silakan kembali ke katalog untuk berbelanja.
        </p>
        <Link
          href="/"
          className="mt-5 inline-block rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-primary-hover"
        >
          Kembali ke Katalog
        </Link>
      </section>
    );
  }

  const hasBankAccount = Boolean(
    order.bankAccount.bank ||
      order.bankAccount.accountNo ||
      order.bankAccount.accountName,
  );

  return (
    <section className="mx-auto w-full max-w-2xl rounded-xl border border-line bg-paper p-5 sm:p-8">
      <div className="border-b border-line pb-5 text-center">
        <span className="inline-block rounded-full bg-success-soft px-3.5 py-1 text-xs font-bold text-success">
          Berhasil
        </span>
        <h1 className="mt-2 text-2xl font-serif font-medium text-primary sm:text-3xl">
          Pesanan diterima
        </h1>
        <p className="mt-1.5 text-sm text-muted">
          Terima kasih telah berbelanja di Toko Telur Bu Cinta.
        </p>

        <div className="mt-4 rounded-xl border border-line bg-cream p-4">
          <p className="text-xs font-medium text-muted">Nomor Pesanan</p>
          <p className="mt-1 font-mono text-xl font-bold tracking-wide text-primary sm:text-2xl">
            {order.orderNo}
          </p>
          <div className="mt-3 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleCopyOrderNo}
              className="rounded-md border border-edge bg-white px-4 py-2 text-xs font-semibold text-primary transition-colors hover:bg-sage"
            >
              {copied ? "Nomor pesanan disalin" : "Salin nomor pesanan"}
            </button>
            <p className="text-xs font-medium text-soft">
              Simpan atau tangkap layar nomor pesanan ini.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-line bg-white p-4 sm:p-5">
        <h2 className="text-lg font-serif font-medium text-primary">
          Instruksi Pembayaran
        </h2>
        {order.paymentMethod === "cod" ? (
          <div className="mt-2 text-sm leading-relaxed text-ink">
            <p className="font-semibold text-primary">
              Metode: COD (Bayar di Tempat)
            </p>
            <p className="mt-1">
              Siapkan uang pas atau tunai sebesar{" "}
              <strong className="tabular-nums">{formatRupiah(order.total)}</strong>{" "}
              untuk dibayarkan langsung saat barang diterima di alamat Anda.
            </p>
          </div>
        ) : (
          <div className="mt-2 space-y-2 text-sm text-ink">
            <p className="font-semibold text-primary">
              Metode: Transfer Bank
            </p>
            {hasBankAccount ? (
              <dl className="space-y-1.5 rounded-md border border-line bg-cream p-3.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Nama Bank</dt>
                  <dd className="font-semibold text-ink">
                    {order.bankAccount.bank || "-"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Nomor Rekening</dt>
                  <dd className="font-mono font-bold text-ink">
                    {order.bankAccount.accountNo || "-"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Nama Pemilik</dt>
                  <dd className="font-semibold text-ink">
                    {order.bankAccount.accountName || "-"}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="rounded-md border border-line bg-cream p-3.5 font-semibold text-primary">
                Hubungi toko untuk nomor rekening.
              </p>
            )}
          </div>
        )}
        <p className="mt-3 border-t border-line pt-3 text-sm text-soft">
          {order.paymentMethod === "cod"
            ? "Toko akan mengonfirmasi paling lambat "
            : "Bayar paling lambat "}
          <strong className="text-ink">
            {formatDateTimeJakarta(order.payBefore)}
          </strong>
          . Lewat dari itu, pesanan ditutup otomatis.
        </p>
      </div>

      <div className="mt-5">
        <h2 className="text-lg font-serif font-medium text-primary">Ringkasan Barang</h2>
        <ul className="mt-3 space-y-2.5 border-b border-line pb-4 text-sm">
          {order.items.map((item, idx) => (
            <li
              key={`${item.productId}-${idx}`}
              className="flex items-start justify-between gap-3"
            >
              <div>
                <p className="font-semibold text-ink">
                  {item.productName}
                </p>
                <p className="text-xs text-muted">
                  {formatKgValue(item.qtyKg)} kg x {formatRupiah(item.unitPrice)}
                </p>
              </div>
              <span className="font-semibold text-ink tabular-nums">
                {formatRupiahUpToTwoDecimals(item.lineTotal)}
              </span>
            </li>
          ))}
        </ul>

        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between gap-3 text-soft">
            <dt>Ongkos kirim</dt>
            <dd className="font-semibold text-success">Gratis (Rp0)</dd>
          </div>
          <div className="flex justify-between gap-3 text-base font-bold text-primary">
            <dt>Total Bayar</dt>
            <dd className="tabular-nums">{formatRupiah(order.total)}</dd>
          </div>
        </dl>
      </div>

      <div className="mt-5 rounded-xl border border-line bg-white p-4 text-sm">
        <h2 className="font-serif font-medium text-primary">Tujuan Pengantaran</h2>
        <dl className="mt-2 space-y-1 text-soft">
          <div>
            <dt className="inline font-semibold">Nama: </dt>
            <dd className="inline">{order.customerName}</dd>
          </div>
          <div>
            <dt className="inline font-semibold">Telepon: </dt>
            <dd className="inline">{order.customerPhone}</dd>
          </div>
          <div>
            <dt className="inline font-semibold">Alamat: </dt>
            <dd className="inline">{order.shipAddress}</dd>
          </div>
          {order.customerNote ? (
            <div>
              <dt className="inline font-semibold">Catatan: </dt>
              <dd className="inline">{order.customerNote}</dd>
            </div>
          ) : null}
        </dl>
      </div>

      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          href="/lacak"
          className="inline-block rounded-md border border-edge bg-white px-6 py-3 text-sm font-bold text-primary transition-colors hover:bg-sage"
        >
          Lacak Pesanan
        </Link>
        <Link
          href="/"
          className="inline-block rounded-md bg-primary px-6 py-3 text-sm font-bold text-paper transition-colors hover:bg-primary-hover"
        >
          Kembali ke Katalog
        </Link>
      </div>
    </section>
  );
}
