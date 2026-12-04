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
      <div className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-8 text-center text-sm text-[#7A5436]">
        Memuat ringkasan pesanan...
      </div>
    );
  }

  if (!order) {
    return (
      <section className="mx-auto w-full max-w-xl rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-8 text-center shadow-sm">
        <h1 className="text-xl font-bold text-[#4A2E1B]">
          Belum Ada Pesanan Baru
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#6B4A31]">
          Ringkasan pesanan hanya tampil setelah Anda selesai membuat pesanan
          baru di perangkat ini. Silakan kembali ke katalog untuk berbelanja.
        </p>
        <Link
          href="/"
          className="mt-5 inline-block rounded-xl bg-[#4A2E1B] px-5 py-2.5 text-sm font-semibold text-[#FFFDF9] transition-colors hover:bg-[#3A2314]"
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
    <section className="mx-auto w-full max-w-2xl rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-5 shadow-sm sm:p-8">
      <div className="border-b border-[#E5D5BE] pb-5 text-center">
        <span className="inline-block rounded-full bg-[#EAF5E8] px-3.5 py-1 text-xs font-bold text-[#285A24]">
          Berhasil
        </span>
        <h1 className="mt-2 text-2xl font-bold text-[#4A2E1B] sm:text-3xl">
          Pesanan diterima
        </h1>
        <p className="mt-1.5 text-sm text-[#6B4A31]">
          Terima kasih telah berbelanja di Toko Telur Bu Cinta.
        </p>

        <div className="mt-4 rounded-2xl border border-[#EADBC5] bg-[#FBF5EC] p-4">
          <p className="text-xs font-medium text-[#7A5436]">Nomor Pesanan</p>
          <p className="mt-1 font-mono text-xl font-bold tracking-wide text-[#4A2E1B] sm:text-2xl">
            {order.orderNo}
          </p>
          <div className="mt-3 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleCopyOrderNo}
              className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-xs font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
            >
              {copied ? "Nomor pesanan disalin" : "Salin nomor pesanan"}
            </button>
            <p className="text-xs font-medium text-[#5C3D26]">
              Simpan atau tangkap layar nomor pesanan ini.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 rounded-2xl border border-[#E5D5BE] bg-white p-4 sm:p-5">
        <h2 className="text-base font-bold text-[#4A2E1B]">
          Instruksi Pembayaran
        </h2>
        {order.paymentMethod === "cod" ? (
          <div className="mt-2 text-sm leading-relaxed text-[#3B2415]">
            <p className="font-semibold text-[#4A2E1B]">
              Metode: COD (Bayar di Tempat)
            </p>
            <p className="mt-1">
              Siapkan uang pas atau tunai sebesar{" "}
              <strong className="tabular-nums">{formatRupiah(order.total)}</strong>{" "}
              untuk dibayarkan langsung saat barang diterima di alamat Anda.
            </p>
          </div>
        ) : (
          <div className="mt-2 space-y-2 text-sm text-[#3B2415]">
            <p className="font-semibold text-[#4A2E1B]">
              Metode: Transfer Bank
            </p>
            {hasBankAccount ? (
              <dl className="space-y-1.5 rounded-xl border border-[#EADBC5] bg-[#FBF5EC] p-3.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-[#7A5436]">Nama Bank</dt>
                  <dd className="font-semibold text-[#3B2415]">
                    {order.bankAccount.bank || "-"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#7A5436]">Nomor Rekening</dt>
                  <dd className="font-mono font-bold text-[#3B2415]">
                    {order.bankAccount.accountNo || "-"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#7A5436]">Nama Pemilik</dt>
                  <dd className="font-semibold text-[#3B2415]">
                    {order.bankAccount.accountName || "-"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 border-t border-[#E5D5BE] pt-2">
                  <dt className="text-[#7A5436]">Batas Waktu Bayar</dt>
                  <dd className="text-right font-medium text-[#3B2415]">
                    {formatDateTimeJakarta(order.payBefore)}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="rounded-xl border border-[#EADBC5] bg-[#FBF5EC] p-3.5 font-semibold text-[#4A2E1B]">
                Hubungi toko untuk nomor rekening.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="mt-5">
        <h2 className="text-base font-bold text-[#4A2E1B]">Ringkasan Barang</h2>
        <ul className="mt-3 space-y-2.5 border-b border-[#E5D5BE] pb-4 text-sm">
          {order.items.map((item, idx) => (
            <li
              key={`${item.productId}-${idx}`}
              className="flex items-start justify-between gap-3"
            >
              <div>
                <p className="font-semibold text-[#3B2415]">
                  {item.productName}
                </p>
                <p className="text-xs text-[#7A5436]">
                  {formatKgValue(item.qtyKg)} kg x {formatRupiah(item.unitPrice)}
                </p>
              </div>
              <span className="font-semibold text-[#3B2415] tabular-nums">
                {formatRupiahUpToTwoDecimals(item.lineTotal)}
              </span>
            </li>
          ))}
        </ul>

        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between gap-3 text-[#5C3D26]">
            <dt>Ongkos kirim</dt>
            <dd className="font-semibold text-[#285A24]">Gratis (Rp0)</dd>
          </div>
          <div className="flex justify-between gap-3 text-base font-bold text-[#4A2E1B]">
            <dt>Total Bayar</dt>
            <dd className="tabular-nums">{formatRupiah(order.total)}</dd>
          </div>
        </dl>
      </div>

      <div className="mt-5 rounded-2xl border border-[#E5D5BE] bg-white p-4 text-sm">
        <h2 className="font-bold text-[#4A2E1B]">Tujuan Pengantaran</h2>
        <dl className="mt-2 space-y-1 text-[#5C3D26]">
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

      <div className="mt-6 text-center">
        <Link
          href="/"
          className="inline-block rounded-xl bg-[#4A2E1B] px-6 py-3 text-sm font-bold text-[#FFFDF9] transition-colors hover:bg-[#3A2314]"
        >
          Kembali ke Katalog
        </Link>
      </div>
    </section>
  );
}
