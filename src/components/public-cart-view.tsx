"use client";

import Decimal from "decimal.js";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  formatKgValue,
  formatRupiah,
  formatRupiahUpToTwoDecimals,
} from "@/lib/format";
import {
  MAX_ONLINE_LINE_QTY_KG,
  MAX_ONLINE_ORDER_QTY_KG,
  MIN_ONLINE_QTY_KG,
  ONLINE_QTY_STEP_KG,
  parseOnlineQtyKg,
  stepOnlineQtyKg,
} from "@/lib/online-cart";
import {
  getSafeProductPhotoUrl,
  removeCartItemStorage,
  updateCartItemQtyStorage,
} from "@/lib/online-cart-client";
import { calculatePosTotals } from "@/lib/pos-calc";
import { useCatalogSync } from "./use-catalog-sync";
import { useOnlineCart } from "./use-online-cart";

export function PublicCartView() {
  const { items, ready } = useOnlineCart();
  const {
    syncState,
    priceUpdatedNotice,
    availabilityByProductId,
    hasItemIssues,
    reloadCatalog,
  } = useCatalogSync(items, ready);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [draftInputs, setDraftInputs] = useState<Record<string, string>>({});

  const totals = useMemo(() => {
    return calculatePosTotals(
      items.map((item) => ({
        qtyKg: item.qtyKg,
        unitPrice: item.pricePerKg,
      })),
    );
  }, [items]);

  const hasInvalidDraft = useMemo(() => {
    return Object.values(draftInputs).some(
      (raw) => parseOnlineQtyKg(raw) === null,
    );
  }, [draftInputs]);

  const checkoutBlocked =
    syncState !== "ready" || hasItemIssues || hasInvalidDraft;

  const minLabel = formatKgValue(MIN_ONLINE_QTY_KG);
  const stepLabel = formatKgValue(ONLINE_QTY_STEP_KG);
  const maxLineLabel = new Decimal(MAX_ONLINE_LINE_QTY_KG).toFixed(0);
  const maxOrderLabel = new Decimal(MAX_ONLINE_ORDER_QTY_KG).toFixed(0);

  function clearDraftForProduct(productId: string) {
    setDraftInputs((prev) => {
      if (!(productId in prev)) return prev;
      const copy = { ...prev };
      delete copy[productId];
      return copy;
    });
  }

  function handleStep(productId: string, currentQty: string, deltaSteps: number) {
    setErrorMessage(null);
    const nextQty = stepOnlineQtyKg(currentQty, deltaSteps);
    const result = updateCartItemQtyStorage(productId, nextQty);
    if (!result.ok) {
      setErrorMessage(result.message);
      return;
    }
    clearDraftForProduct(productId);
  }

  function handleQtyCommit(productId: string, rawValue: string) {
    setErrorMessage(null);
    const result = updateCartItemQtyStorage(productId, rawValue);
    // Selalu hapus draft setelah commit/blur agar input tidak valid kembali ke nilai valid terakhir
    clearDraftForProduct(productId);
    if (!result.ok) {
      setErrorMessage(result.message);
    }
  }

  function handleRemove(productId: string) {
    setErrorMessage(null);
    removeCartItemStorage(productId);
    clearDraftForProduct(productId);
  }

  if (!ready) {
    return (
      <div className="rounded-xl border border-line bg-paper p-8 text-center text-sm text-muted">
        Memuat keranjang belanja...
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <section className="rounded-xl border border-line bg-paper p-8 text-center">
        <h2 className="text-xl font-serif font-medium text-primary">
          Keranjang Belanja Kosong
        </h2>
        <p className="mt-2 text-sm text-muted">
          Silakan pilih telur segar dari katalog kami terlebih dahulu.
        </p>
        <Link
          href="/"
          className="mt-5 inline-block rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-primary-hover"
        >
          Lihat Katalog
        </Link>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-5 lg:grid lg:grid-cols-3 lg:items-start">
      <div className="flex flex-col gap-3 lg:col-span-2">
        {syncState === "loading" ? (
          <div className="rounded-xl border border-line bg-paper px-4 py-3 text-sm text-muted">
            Memeriksa harga dan ketersediaan stok terbaru...
          </div>
        ) : null}

        {syncState === "error" ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            <span>Gagal memeriksa harga dan stok terbaru dari toko.</span>
            <button
              type="button"
              onClick={() => void reloadCatalog()}
              className="rounded-md border border-danger-line bg-white px-3 py-1 text-xs font-semibold text-danger hover:bg-danger-soft"
            >
              Coba Lagi
            </button>
          </div>
        ) : null}

        {priceUpdatedNotice ? (
          <div
            role="status"
            className="rounded-xl border border-edge bg-tint px-4 py-3 text-sm text-soft"
          >
            Harga produk di keranjang telah diperbarui mengikuti harga terbaru
            dari toko.
          </div>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            {errorMessage}
          </div>
        ) : null}

        <div className="rounded-xl border border-line bg-paper px-4 py-3 text-xs text-muted">
          Minimal pembelian {minLabel} kg dengan kelipatan {stepLabel} kg (maksimal{" "}
          {maxLineLabel} kg per barang dan {maxOrderLabel} kg per pesanan).
        </div>

        <ul className="flex flex-col gap-3">
          {items.map((item, idx) => {
            const lineTotal = totals.lineTotals[idx] ?? "0.00";
            const photoSrc = getSafeProductPhotoUrl(item.photoUrl);
            const hasDraft = item.productId in draftInputs;
            const inputValue = hasDraft
              ? draftInputs[item.productId]
              : item.qtyKg.replace(".", ",");
            const isDraftInvalid =
              hasDraft && parseOnlineQtyKg(draftInputs[item.productId]) === null;
            const availability = availabilityByProductId.get(item.productId);
            const hasAvailabilityIssue =
              availability !== undefined && availability.kind !== "ok";

            return (
              <li
                key={item.productId}
                className={`flex flex-col gap-3 rounded-xl border p-4 ${
                  hasAvailabilityIssue
                    ? "border-danger-line bg-danger-soft"
                    : "border-line bg-paper"
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photoSrc}
                      alt={item.name}
                      onError={(event) => {
                        const img = event.currentTarget;
                        if (
                          img.getAttribute("src") === "/products/telur-placeholder.svg"
                        ) {
                          return;
                        }
                        img.src = "/products/telur-placeholder.svg";
                      }}
                      className="h-16 w-16 shrink-0 rounded-md border border-line object-cover"
                    />
                    <div>
                      <h2 className="text-lg font-serif font-medium text-primary">
                        {item.name}
                      </h2>
                      <p className="text-sm text-muted">
                        {formatRupiah(item.pricePerKg)} / kg
                      </p>
                      <p className="mt-1 text-sm font-semibold text-primary tabular-nums">
                        Subtotal: {formatRupiahUpToTwoDecimals(lineTotal)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Kurangi ${item.name} ${stepLabel} kg`}
                        onClick={() => handleStep(item.productId, item.qtyKg, -1)}
                        disabled={
                          availability?.kind === "unavailable" ||
                          availability?.kind === "out_of_stock" ||
                          new Decimal(item.qtyKg).lessThanOrEqualTo(
                            MIN_ONLINE_QTY_KG,
                          )
                        }
                        className="h-10 rounded-md border border-edge bg-white px-3 text-sm font-bold text-primary transition-colors hover:bg-sage disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        -{stepLabel}
                      </button>

                      <div
                        className={`flex items-center rounded-md border bg-white px-2 ${
                          isDraftInvalid ? "border-danger" : "border-edge"
                        }`}
                      >
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Jumlah kg untuk ${item.name}`}
                          value={inputValue}
                          disabled={
                            availability?.kind === "unavailable" ||
                            availability?.kind === "out_of_stock"
                          }
                          onChange={(event) => {
                            setDraftInputs((prev) => ({
                              ...prev,
                              [item.productId]: event.target.value,
                            }));
                          }}
                          onBlur={(event) =>
                            handleQtyCommit(item.productId, event.target.value)
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              handleQtyCommit(
                                item.productId,
                                event.currentTarget.value,
                              );
                            }
                          }}
                          className="h-10 w-16 bg-transparent text-center text-sm font-semibold text-ink tabular-nums focus:outline-none disabled:opacity-50"
                        />
                        <span className="text-xs text-muted">kg</span>
                      </div>

                      <button
                        type="button"
                        aria-label={`Tambah ${item.name} ${stepLabel} kg`}
                        onClick={() => handleStep(item.productId, item.qtyKg, 1)}
                        disabled={
                          availability?.kind === "unavailable" ||
                          availability?.kind === "out_of_stock" ||
                          new Decimal(item.qtyKg).greaterThanOrEqualTo(
                            MAX_ONLINE_LINE_QTY_KG,
                          ) ||
                          (availability?.kind === "ok" &&
                            new Decimal(item.qtyKg)
                              .plus(ONLINE_QTY_STEP_KG)
                              .greaterThan(availability.availableQtyKg))
                        }
                        className="h-10 rounded-md border border-edge bg-white px-3 text-sm font-bold text-primary transition-colors hover:bg-sage disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        +{stepLabel}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemove(item.productId)}
                      className="rounded-md border border-danger-line bg-white px-3 py-2 text-xs font-semibold text-danger transition-colors hover:bg-danger-soft"
                    >
                      Hapus
                    </button>
                  </div>
                </div>

                {hasAvailabilityIssue && availability.message ? (
                  <p className="text-xs font-semibold text-danger">
                    {availability.message}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>

      <aside className="rounded-xl border border-line bg-paper p-5">
        <h2 className="text-lg font-serif font-medium text-primary">Ringkasan Belanja</h2>
        <dl className="mt-4 space-y-2.5 text-sm">
          <div className="flex items-center justify-between gap-3 text-soft">
            <dt>Total berat</dt>
            <dd className="font-semibold tabular-nums">
              {formatKgValue(totals.totalQtyKg)} kg
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 text-soft">
            <dt>Ongkos kirim (Purwodadi)</dt>
            <dd className="font-semibold text-success">Gratis (Rp0)</dd>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-line pt-3 text-base font-bold text-primary">
            <dt>Total Bayar</dt>
            <dd className="tabular-nums">{formatRupiah(totals.total)}</dd>
          </div>
        </dl>

        {hasInvalidDraft ? (
          <p className="mt-3 text-xs font-medium text-danger">
            Perbaiki jumlah barang yang belum valid sebelum melanjutkan ke
            checkout.
          </p>
        ) : hasItemIssues && syncState === "ready" ? (
          <p className="mt-3 text-xs font-medium text-danger">
            Perbaiki atau hapus barang yang stoknya kurang/tidak tersedia
            sebelum checkout.
          </p>
        ) : null}

        <div className="mt-5 flex flex-col gap-2.5">
          {checkoutBlocked ? (
            <button
              type="button"
              disabled
              className="w-full cursor-not-allowed rounded-md bg-primary px-4 py-3 text-center text-sm font-bold text-paper opacity-45"
            >
              Lanjut ke Checkout
            </button>
          ) : (
            <Link
              href="/checkout"
              className="w-full rounded-md bg-primary px-4 py-3 text-center text-sm font-bold text-paper transition-colors hover:bg-primary-hover"
            >
              Lanjut ke Checkout
            </Link>
          )}
          <Link
            href="/"
            className="w-full rounded-md border border-edge bg-white px-4 py-2.5 text-center text-sm font-semibold text-primary transition-colors hover:bg-sage"
          >
            Tambah Produk Lain
          </Link>
        </div>
      </aside>
    </div>
  );
}
