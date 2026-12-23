"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  formatDateTimeJakarta,
  formatKgValue,
  formatRupiah,
  formatRupiahUpToTwoDecimals,
} from "@/lib/format";
import { readLastOrderReceipt } from "@/lib/online-cart-client";
import { ORDER_STATUS_LABELS } from "@/lib/order-status";
import type { TrackedOrderDto } from "@/lib/order-tracking";

const INPUT_CLASS =
  "mt-1.5 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-faint focus:border-primary focus:outline-none";

function statusLabel(status: string, paymentMethod: string): string {
  // Pembeli COD tidak perlu membayar dulu, yang ditunggu adalah konfirmasi toko
  if (status === "pending_payment" && paymentMethod === "cod") {
    return "Menunggu Konfirmasi Toko";
  }
  return ORDER_STATUS_LABELS[status] ?? status;
}

export function PublicOrderTracker() {
  const [orderNo, setOrderNo] = useState("");
  const [phone, setPhone] = useState("");
  const [order, setOrder] = useState<TrackedOrderDto | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  useEffect(() => {
    // Pesanan yang baru dibuat di perangkat ini langsung terisi
    const timer = window.setTimeout(() => {
      const last = readLastOrderReceipt();
      if (!last) return;
      setOrderNo((current) => current || last.orderNo);
      setPhone((current) => current || last.customerPhone);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function send(path: "track" | "cancel", body: { orderNo: string; phone: string }) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/v1/orders/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => null)) as {
        order?: TrackedOrderDto;
        error?: { message?: string };
      } | null;
      if (!response.ok || !data?.order) {
        setMessage(data?.error?.message ?? "Pesanan gagal dimuat. Silakan coba lagi.");
        if (path === "track") setOrder(null);
        return;
      }
      setOrder(data.order);
    } catch {
      setMessage(
        "Tidak dapat terhubung ke toko saat ini. Periksa koneksi internet Anda lalu coba lagi.",
      );
    } finally {
      setBusy(false);
      setConfirmingCancel(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send("track", { orderNo, phone });
  }

  return (
    <>
      <form
        onSubmit={handleSubmit}
        className="grid gap-4 rounded-xl border border-line bg-paper p-5 sm:grid-cols-2 sm:p-6"
      >
        <div>
          <label htmlFor="trackOrderNo" className="block text-sm font-semibold text-primary">
            Nomor Pesanan
          </label>
          <input
            id="trackOrderNo"
            type="text"
            required
            autoComplete="off"
            value={orderNo}
            onChange={(event) => setOrderNo(event.target.value)}
            placeholder="TLR-20261223-0001"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor="trackPhone" className="block text-sm font-semibold text-primary">
            Nomor Telepon
          </label>
          <input
            id="trackPhone"
            type="tel"
            required
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="081234567890"
            className={INPUT_CLASS}
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-primary px-6 py-3 text-sm font-bold text-paper transition-colors hover:bg-primary-hover disabled:opacity-60 sm:col-span-2"
        >
          {busy ? "Memuat..." : "Lihat Status"}
        </button>
      </form>

      {message ? (
        <div
          role="alert"
          className="rounded-md border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          {message}
        </div>
      ) : null}

      {order ? (
        <section
          aria-live="polite"
          className="rounded-xl border border-line bg-paper p-5 text-sm sm:p-6"
        >
          <p className="font-mono text-xs text-muted">{order.orderNo}</p>
          <h2 className="mt-1 font-serif text-2xl font-medium text-primary">
            {statusLabel(order.status, order.paymentMethod)}
          </h2>
          {order.status === "pending_payment" ? (
            <p className="mt-1 text-soft">
              Batas waktu {order.paymentMethod === "cod" ? "konfirmasi" : "bayar"}:{" "}
              {formatDateTimeJakarta(order.payBefore)}
            </p>
          ) : null}
          {order.cancelReason ? (
            <p className="mt-1 text-soft">Alasan: {order.cancelReason}</p>
          ) : null}
          {order.refund ? (
            <p className="mt-3 rounded-md border border-line bg-cream p-3.5 font-semibold text-ink">
              {order.refund === "due"
                ? `Pembayaran ${formatRupiah(order.total)} akan dikembalikan oleh toko. Silakan hubungi toko untuk memberi tahu rekening Anda.`
                : `Pembayaran ${formatRupiah(order.total)} sudah dikembalikan oleh toko.`}
            </p>
          ) : null}

          {order.bankAccount ? (
            <dl className="mt-4 space-y-1.5 rounded-md border border-line bg-cream p-3.5">
              {[
                ["Nama Bank", order.bankAccount.bank],
                ["Nomor Rekening", order.bankAccount.accountNo],
                ["Nama Pemilik", order.bankAccount.accountName],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="text-muted">{label}</dt>
                  <dd className="text-right font-semibold text-ink">{value || "-"}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          <ul className="mt-4 space-y-2 border-t border-line pt-4">
            {order.items.map((item) => (
              <li key={item.id} className="flex justify-between gap-3">
                <span>
                  {item.productName}{" "}
                  <span className="text-muted">({formatKgValue(item.qtyKg)} kg)</span>
                </span>
                <span className="tabular-nums">
                  {formatRupiahUpToTwoDecimals(item.lineTotal)}
                </span>
              </li>
            ))}
            <li className="flex justify-between gap-3 border-t border-line pt-2 font-bold text-primary">
              <span>
                Total ({order.paymentMethod === "cod" ? "COD" : "Transfer Bank"})
              </span>
              <span className="tabular-nums">{formatRupiah(order.total)}</span>
            </li>
          </ul>

          <h3 className="mt-5 font-semibold text-primary">Riwayat</h3>
          <ol className="mt-2 space-y-1.5">
            {order.history.map((entry) => (
              <li key={entry.id} className="flex flex-wrap justify-between gap-x-3">
                <span>{statusLabel(entry.status, order.paymentMethod)}</span>
                <span className="text-muted">{formatDateTimeJakarta(entry.createdAt)}</span>
              </li>
            ))}
          </ol>

          {order.canCancel ? (
            <div className="mt-5 border-t border-line pt-4">
              {confirmingCancel ? (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="w-full font-semibold text-danger">
                    Batalkan pesanan ini? Pembatalan tidak bisa diurungkan.
                    {order.status === "paid"
                      ? " Pembayaran Anda akan dikembalikan oleh toko."
                      : order.paymentMethod === "bank_transfer"
                        ? " Jika sudah transfer, jangan batalkan dan hubungi toko."
                        : ""}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void send("cancel", { orderNo: order.orderNo, phone })
                    }
                    className="rounded-md bg-danger px-4 py-2.5 font-semibold text-white disabled:opacity-60"
                  >
                    Ya, batalkan
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingCancel(false)}
                    className="rounded-md border border-edge bg-white px-4 py-2.5 font-semibold text-primary hover:bg-sage"
                  >
                    Tidak jadi
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingCancel(true)}
                  className="rounded-md border border-danger-line bg-white px-4 py-2.5 font-semibold text-danger hover:bg-danger-soft"
                >
                  Batalkan Pesanan
                </button>
              )}
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
