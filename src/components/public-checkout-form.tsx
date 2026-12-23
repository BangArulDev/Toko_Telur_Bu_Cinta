"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import {
  formatKgValue,
  formatRupiah,
  formatRupiahUpToTwoDecimals,
} from "@/lib/format";
import {
  clearCartStorage,
  saveLastOrderReceipt,
} from "@/lib/online-cart-client";
import type { PaymentMethod } from "@/lib/payment-methods";
import { calculatePosTotals } from "@/lib/pos-calc";
import { createOrderSchema } from "@/lib/validation/order";
import { formatZodFieldErrors } from "@/lib/validation/stock";
import { useCatalogSync } from "./use-catalog-sync";
import { useOnlineCart } from "./use-online-cart";

const PAYMENT_OPTIONS: {
  value: PaymentMethod;
  label: string;
  description: string;
}[] = [
  {
    value: "cod",
    label: "COD (Bayar di Tempat)",
    description: "Bayar tunai saat telur diterima.",
  },
  {
    value: "bank_transfer",
    label: "Transfer Bank",
    description: "Nomor rekening tampil setelah pesanan dibuat.",
  },
];

export function PublicCheckoutForm() {
  const router = useRouter();
  const { items, ready } = useOnlineCart();
  const {
    syncState,
    paymentMethods,
    priceUpdatedNotice,
    availabilityByProductId,
    hasItemIssues,
    reloadCatalog,
  } = useCatalogSync(items, ready);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [shipAddress, setShipAddress] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>("cod");
  const [website, setWebsite] = useState("");

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Jika pilihan pembeli sedang dinonaktifkan toko, pakai metode yang masih tersedia
  const paymentMethod = paymentMethods.includes(selectedMethod)
    ? selectedMethod
    : paymentMethods[0];
  const canSubmit =
    !submitting &&
    syncState === "ready" &&
    !hasItemIssues &&
    paymentMethod !== undefined;

  const totals = useMemo(() => {
    return calculatePosTotals(
      items.map((item) => ({
        qtyKg: item.qtyKg,
        unitPrice: item.pricePerKg,
      })),
    );
  }, [items]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;

    setFieldErrors({});
    setFormError(null);

    const payload = {
      items: items.map((item) => ({
        productId: item.productId,
        qtyKg: item.qtyKg,
      })),
      customerName,
      customerPhone,
      shipAddress,
      customerNote,
      paymentMethod,
      website,
    };

    // Jika honeypot kosong, jalankan validasi klien agar pesan galat langsung tampil
    if (!website.trim()) {
      const parsed = createOrderSchema.safeParse(payload);
      if (!parsed.success) {
        setFieldErrors(formatZodFieldErrors(parsed.error.issues));
        setFormError(
          parsed.error.issues[0]?.message ??
            "Mohon periksa kembali isian formulir Anda.",
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/v1/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await response.json().catch(() => null)) as
        | {
            order?: Parameters<typeof saveLastOrderReceipt>[0];
            error?: {
              code?: string;
              message?: string;
              fieldErrors?: Record<string, string>;
            };
          }
        | null;

      if (!response.ok || !data?.order) {
        setFieldErrors(data?.error?.fieldErrors ?? {});
        setFormError(
          data?.error?.message ??
            "Pesanan gagal dikirim. Silakan periksa kembali data Anda atau coba lagi.",
        );
        if (data?.error?.code === "PAYMENT_METHOD_UNAVAILABLE") {
          void reloadCatalog();
        }
        return;
      }

      saveLastOrderReceipt(data.order);
      clearCartStorage();
      router.push("/pesanan/diterima");
    } catch {
      setFormError(
        "Tidak dapat terhubung ke toko saat ini. Periksa koneksi internet Anda lalu coba lagi.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (!ready) {
    return (
      <div className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-8 text-center text-sm text-[#7A5436]">
        Memuat formulir pesanan...
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <section className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-8 text-center shadow-sm">
        <h2 className="text-xl font-bold text-[#4A2E1B]">
          Keranjang Belanja Kosong
        </h2>
        <p className="mt-2 text-sm text-[#6B4A31]">
          Tambahkan produk telur ke keranjang terlebih dahulu sebelum mengisi
          formulir pesanan.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="rounded-xl bg-[#4A2E1B] px-5 py-2.5 text-sm font-semibold text-[#FFFDF9] transition-colors hover:bg-[#3A2314]"
          >
            Lihat Katalog
          </Link>
          <Link
            href="/keranjang"
            className="rounded-xl border border-[#CBB18D] bg-white px-5 py-2.5 text-sm font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
          >
            Buka Keranjang
          </Link>
        </div>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-3 lg:items-start">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-5 rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-5 shadow-sm sm:p-6 lg:col-span-2"
      >
        <div className="rounded-xl border border-[#EADBC5] bg-[#FBF5EC] px-4 py-3 text-xs leading-relaxed text-[#5C3D26]">
          Pengantaran khusus wilayah sekitar <strong>Purwodadi</strong> dengan
          ongkos kirim <strong>gratis (Rp0)</strong>.
        </div>

        {syncState === "loading" ? (
          <div className="rounded-xl border border-[#EADBC5] bg-[#FFFDF9] px-4 py-3 text-sm text-[#7A5436]">
            Memeriksa harga dan ketersediaan stok terbaru...
          </div>
        ) : null}

        {syncState === "error" ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D98276] bg-[#FDF1EF] px-4 py-3 text-sm text-[#8F291E]"
          >
            <span>Gagal memeriksa harga dan stok terbaru dari toko.</span>
            <button
              type="button"
              onClick={() => void reloadCatalog()}
              className="rounded-lg border border-[#D98276] bg-white px-3 py-1 text-xs font-semibold text-[#8F291E] hover:bg-[#FCE6E3]"
            >
              Coba Lagi
            </button>
          </div>
        ) : null}

        {priceUpdatedNotice ? (
          <div
            role="status"
            className="rounded-xl border border-[#D6C29F] bg-[#FFF9ED] px-4 py-3 text-sm text-[#5C3D26]"
          >
            Harga produk pada ringkasan pesanan telah diperbarui mengikuti harga
            terbaru dari toko.
          </div>
        ) : null}

        {hasItemIssues && syncState === "ready" ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D98276] bg-[#FDF1EF] px-4 py-3 text-sm text-[#8F291E]"
          >
            <span>
              Ada barang di keranjang yang stoknya kurang atau tidak tersedia.
              Silakan sesuaikan di keranjang.
            </span>
            <Link
              href="/keranjang"
              className="font-semibold underline underline-offset-2"
            >
              Ubah Keranjang
            </Link>
          </div>
        ) : null}

        {formError ? (
          <div
            role="alert"
            className="rounded-xl border border-[#D98276] bg-[#FDF1EF] px-4 py-3 text-sm text-[#8F291E]"
          >
            {formError}
          </div>
        ) : null}

        {/* Kolom jebakan tersembunyi untuk mencegah pengiriman otomatis */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden opacity-0"
        >
          <label htmlFor="checkout-website">Situs web</label>
          <input
            id="checkout-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </div>

        <div>
          <label
            htmlFor="customerName"
            className="block text-sm font-semibold text-[#4A2E1B]"
          >
            Nama Lengkap <span className="text-[#9E2A2B]">*</span>
          </label>
          <input
            id="customerName"
            name="customerName"
            type="text"
            required
            value={customerName}
            onChange={(event) => setCustomerName(event.target.value)}
            placeholder="Contoh: Siti Aminah"
            className="mt-1.5 w-full rounded-xl border border-[#CBB18D] bg-white px-3.5 py-2.5 text-sm text-[#3B2415] placeholder:text-[#A48D78] focus:border-[#4A2E1B] focus:outline-none"
          />
          {fieldErrors.customerName ? (
            <p className="mt-1 text-xs text-[#9E2A2B]">
              {fieldErrors.customerName}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="customerPhone"
            className="block text-sm font-semibold text-[#4A2E1B]"
          >
            Nomor Telepon / WhatsApp <span className="text-[#9E2A2B]">*</span>
          </label>
          <input
            id="customerPhone"
            name="customerPhone"
            type="tel"
            inputMode="tel"
            required
            value={customerPhone}
            onChange={(event) => setCustomerPhone(event.target.value)}
            placeholder="Contoh: 081234567890"
            className="mt-1.5 w-full rounded-xl border border-[#CBB18D] bg-white px-3.5 py-2.5 text-sm text-[#3B2415] placeholder:text-[#A48D78] focus:border-[#4A2E1B] focus:outline-none"
          />
          <p className="mt-1 text-xs text-[#7A5436]">
            Awali dengan 08, 62, atau +62 (9 sampai 12 digit setelah kode negara).
          </p>
          {fieldErrors.customerPhone ? (
            <p className="mt-1 text-xs text-[#9E2A2B]">
              {fieldErrors.customerPhone}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="shipAddress"
            className="block text-sm font-semibold text-[#4A2E1B]"
          >
            Alamat Pengantaran (Sekitar Purwodadi){" "}
            <span className="text-[#9E2A2B]">*</span>
          </label>
          <textarea
            id="shipAddress"
            name="shipAddress"
            rows={3}
            required
            value={shipAddress}
            onChange={(event) => setShipAddress(event.target.value)}
            placeholder="Contoh: Jl. Diponegoro No. 12, Purwodadi, dekat pasar pagi"
            className="mt-1.5 w-full rounded-xl border border-[#CBB18D] bg-white px-3.5 py-2.5 text-sm text-[#3B2415] placeholder:text-[#A48D78] focus:border-[#4A2E1B] focus:outline-none"
          />
          {fieldErrors.shipAddress ? (
            <p className="mt-1 text-xs text-[#9E2A2B]">
              {fieldErrors.shipAddress}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="customerNote"
            className="block text-sm font-semibold text-[#4A2E1B]"
          >
            Catatan (Opsional)
          </label>
          <textarea
            id="customerNote"
            name="customerNote"
            rows={2}
            maxLength={255}
            value={customerNote}
            onChange={(event) => setCustomerNote(event.target.value)}
            placeholder="Contoh: Titip di pagar depan atau antar sore"
            className="mt-1.5 w-full rounded-xl border border-[#CBB18D] bg-white px-3.5 py-2.5 text-sm text-[#3B2415] placeholder:text-[#A48D78] focus:border-[#4A2E1B] focus:outline-none"
          />
          {fieldErrors.customerNote ? (
            <p className="mt-1 text-xs text-[#9E2A2B]">
              {fieldErrors.customerNote}
            </p>
          ) : null}
        </div>

        <fieldset>
          <legend className="text-sm font-semibold text-[#4A2E1B]">
            Metode Pembayaran <span className="text-[#9E2A2B]">*</span>
          </legend>
          {syncState === "ready" && paymentMethods.length === 0 ? (
            <p
              role="alert"
              className="mt-2 rounded-xl border border-[#D98276] bg-[#FDF1EF] px-4 py-3 text-sm text-[#8F291E]"
            >
              Belum ada metode pembayaran yang tersedia. Silakan hubungi toko.
            </p>
          ) : null}
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {PAYMENT_OPTIONS.filter((option) =>
              paymentMethods.includes(option.value),
            ).map((option) => (
              <label
                key={option.value}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                  paymentMethod === option.value
                    ? "border-[#4A2E1B] bg-[#FBF5EC]"
                    : "border-[#E5D5BE] bg-white hover:bg-[#FDF8F1]"
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value={option.value}
                  checked={paymentMethod === option.value}
                  onChange={() => setSelectedMethod(option.value)}
                  className="mt-1 accent-[#4A2E1B]"
                />
                <div>
                  <p className="text-sm font-bold text-[#4A2E1B]">
                    {option.label}
                  </p>
                  <p className="mt-0.5 text-xs text-[#6B4A31]">
                    {option.description}
                  </p>
                </div>
              </label>
            ))}
          </div>
          {fieldErrors.paymentMethod ? (
            <p className="mt-1 text-xs text-[#9E2A2B]">
              {fieldErrors.paymentMethod}
            </p>
          ) : null}
        </fieldset>

        <div className="flex flex-col gap-2.5 pt-2 sm:flex-row sm:justify-between">
          <Link
            href="/keranjang"
            className="rounded-xl border border-[#CBB18D] bg-white px-5 py-3 text-center text-sm font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
          >
            Kembali ke Keranjang
          </Link>
          <button
            type="submit"
            disabled={!canSubmit}
            className="rounded-xl bg-[#4A2E1B] px-6 py-3 text-sm font-bold text-[#FFFDF9] transition-colors hover:bg-[#3A2314] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Mengirim Pesanan..." : "Buat Pesanan"}
          </button>
        </div>
      </form>

      <aside className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-5 shadow-sm">
        <h2 className="text-lg font-bold text-[#4A2E1B]">Ringkasan Pesanan</h2>
        <ul className="mt-4 space-y-3 border-b border-[#E5D5BE] pb-4 text-sm">
          {items.map((item, idx) => {
            const availability = availabilityByProductId.get(item.productId);
            const hasIssue =
              availability !== undefined && availability.kind !== "ok";
            return (
              <li key={item.productId} className="space-y-1">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[#3B2415]">{item.name}</p>
                    <p className="text-xs text-[#7A5436]">
                      {formatKgValue(item.qtyKg)} kg x{" "}
                      {formatRupiah(item.pricePerKg)}
                    </p>
                  </div>
                  <span className="font-semibold text-[#3B2415] tabular-nums">
                    {formatRupiahUpToTwoDecimals(totals.lineTotals[idx] ?? "0")}
                  </span>
                </div>
                {hasIssue && availability.message ? (
                  <p className="text-xs font-semibold text-[#9E2A2B]">
                    {availability.message}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>

        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex items-center justify-between gap-3 text-[#5C3D26]">
            <dt>Total berat</dt>
            <dd className="font-semibold tabular-nums">
              {formatKgValue(totals.totalQtyKg)} kg
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 text-[#5C3D26]">
            <dt>Ongkos kirim</dt>
            <dd className="font-semibold text-[#285A24]">Gratis (Rp0)</dd>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-[#E5D5BE] pt-3 text-base font-bold text-[#4A2E1B]">
            <dt>Total Bayar</dt>
            <dd className="tabular-nums">{formatRupiah(totals.total)}</dd>
          </div>
        </dl>
      </aside>
    </div>
  );
}
