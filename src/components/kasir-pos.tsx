"use client";

import Decimal from "decimal.js";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  formatDateTimeJakarta,
  formatKg,
  formatKgValue,
  formatRupiah,
} from "@/lib/format";
import {
  calculatePosTotals,
  type PosProductDto,
  type PosTransactionSummary,
} from "@/lib/pos-calc";
import {
  createPosTransactionSchema,
  MIN_POS_QTY_KG,
  parsePaidRupiah,
  parsePosQtyKg,
} from "@/lib/validation/pos";
import { STOCK_REFRESH_MS, useVisiblePolling } from "./use-visible-polling";

type CartLine = {
  productId: string;
  name: string;
  pricePerKg: string;
  qtyInput: string;
  stockKg: string;
};

const QUICK_STEP_KG = new Decimal("0.25");
const DEFAULT_ADD_KG = new Decimal("1.00");
const MIN_QTY_DECIMAL = new Decimal(MIN_POS_QTY_KG);

function formatInputFromDecimal(value: Decimal): string {
  return value.toFixed(2).replace(".", ",");
}

export function KasirPos({
  initialProducts,
}: {
  initialProducts: PosProductDto[];
}) {
  const [products, setProducts] = useState<PosProductDto[]>(initialProducts);
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingProducts, setLoadingProducts] = useState(false);
  const lastFetchedQueryRef = useRef("");
  const abortControllerRef = useRef<AbortController | null>(null);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [paidInput, setPaidInput] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const refreshingStockRef = useRef(false);
  const requestIdRef = useRef<string | undefined>(undefined);
  const [receipt, setReceipt] = useState<PosTransactionSummary | null>(null);

  // Isi yang berubah berarti penjualan lain, jadi tidak boleh dianggap kiriman ulang
  useEffect(() => {
    requestIdRef.current = undefined;
  }, [cart, paidInput]);

  const fetchProducts = useCallback(async (q: string, options?: { silent?: boolean }) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    lastFetchedQueryRef.current = q;
    if (!options?.silent) setLoadingProducts(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      const response = await fetch(`/api/v1/pos/products?${params.toString()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        if (options?.silent) return;
        setErrorMessage(data?.error?.message ?? "Gagal memuat daftar produk.");
        return;
      }
      setProducts(Array.isArray(data?.items) ? data.items : []);
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError")
      ) {
        return;
      }
      if (options?.silent) return;
      setErrorMessage("Gagal terhubung ke server.");
    } finally {
      if (abortControllerRef.current === controller) {
        setLoadingProducts(false);
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (lastFetchedQueryRef.current === searchQuery) {
      return;
    }
    const timer = setTimeout(() => {
      void fetchProducts(searchQuery);
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchProducts, searchQuery]);

  // Stok ikut berubah saat ada pesanan online; pencarian yang sedang berjalan didahulukan
  useVisiblePolling(() => {
    if (
      submitting ||
      loadingProducts ||
      refreshingStockRef.current ||
      lastFetchedQueryRef.current !== searchQuery
    ) {
      return;
    }
    refreshingStockRef.current = true;
    void fetchProducts(searchQuery, { silent: true }).finally(() => {
      refreshingStockRef.current = false;
    });
  }, STOCK_REFRESH_MS);

  const productLookup = useMemo(() => {
    return new Map(products.map((p) => [p.id, p]));
  }, [products]);

  const parsedCart = useMemo(() => {
    const validLines: { qtyKg: string; unitPrice: string }[] = [];
    let hasInvalidQty = false;
    let stockViolationMessage = "";

    for (const line of cart) {
      const parsedQty = parsePosQtyKg(line.qtyInput);
      if (!parsedQty) {
        hasInvalidQty = true;
        continue;
      }
      const liveProduct = productLookup.get(line.productId);
      const availableStockStr = liveProduct?.qtyKg ?? line.stockKg;
      if (new Decimal(parsedQty).greaterThan(availableStockStr)) {
        if (!stockViolationMessage) {
          stockViolationMessage = `Stok "${line.name}" tidak mencukupi. Stok hanya ${formatKg(availableStockStr)}.`;
        }
      }
      validLines.push({
        qtyKg: parsedQty,
        unitPrice: liveProduct?.pricePerKg ?? line.pricePerKg,
      });
    }

    const parsedPaid = parsePaidRupiah(paidInput);
    const totals = calculatePosTotals(validLines, parsedPaid ?? undefined);

    return {
      totals,
      hasInvalidQty,
      stockViolationMessage,
      parsedPaid,
    };
  }, [cart, paidInput, productLookup]);

  function addProductToCart(product: PosProductDto) {
    setErrorMessage("");
    setReceipt(null);

    const stockDec = new Decimal(product.qtyKg);
    if (stockDec.lessThanOrEqualTo(0)) {
      setErrorMessage(`Stok "${product.name}" habis (${formatKg(product.qtyKg)}).`);
      return;
    }

    setCart((prev) => {
      const existingIdx = prev.findIndex((item) => item.productId === product.id);
      if (existingIdx === -1) {
        const initialQty = stockDec.greaterThanOrEqualTo(DEFAULT_ADD_KG)
          ? DEFAULT_ADD_KG
          : stockDec;
        return [
          ...prev,
          {
            productId: product.id,
            name: product.name,
            pricePerKg: product.pricePerKg,
            qtyInput: formatInputFromDecimal(initialQty),
            stockKg: product.qtyKg,
          },
        ];
      }

      const existing = prev[existingIdx];
      const currentParsed = parsePosQtyKg(existing.qtyInput);
      const currentDec = currentParsed ? new Decimal(currentParsed) : new Decimal("0.00");
      const nextDec = currentDec.plus(QUICK_STEP_KG);
      if (nextDec.greaterThan(stockDec)) {
        setErrorMessage(
          `Stok "${product.name}" tidak mencukupi. Stok hanya ${formatKg(product.qtyKg)}.`,
        );
        return prev;
      }

      return prev.map((item, idx) =>
        idx === existingIdx
          ? {
              ...item,
              pricePerKg: product.pricePerKg,
              stockKg: product.qtyKg,
              qtyInput: formatInputFromDecimal(nextDec),
            }
          : item,
      );
    });
  }

  function updateLineQtyInput(productId: string, nextValue: string) {
    setErrorMessage("");
    setCart((prev) =>
      prev.map((item) =>
        item.productId === productId ? { ...item, qtyInput: nextValue } : item,
      ),
    );
  }

  function stepLineQty(productId: string, delta: Decimal) {
    setErrorMessage("");
    setCart((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const parsed = parsePosQtyKg(item.qtyInput);
        const current = parsed ? new Decimal(parsed) : MIN_QTY_DECIMAL;
        const next = current.plus(delta);
        if (next.lessThan(MIN_QTY_DECIMAL)) {
          return { ...item, qtyInput: formatInputFromDecimal(MIN_QTY_DECIMAL) };
        }
        const liveStock = productLookup.get(item.productId)?.qtyKg ?? item.stockKg;
        if (next.greaterThan(liveStock)) {
          setErrorMessage(
            `Stok "${item.name}" tidak mencukupi. Stok hanya ${formatKg(liveStock)}.`,
          );
          return item;
        }
        return { ...item, qtyInput: formatInputFromDecimal(next) };
      }),
    );
  }

  function removeLine(productId: string) {
    setErrorMessage("");
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  }

  function startNewTransaction() {
    setReceipt(null);
    setCart([]);
    setPaidInput("");
    setErrorMessage("");
  }

  async function handleCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage("");

    if (cart.length === 0) {
      setErrorMessage("Keranjang kasir belum memiliki barang.");
      return;
    }

    if (parsedCart.hasInvalidQty) {
      setErrorMessage(
        `Periksa jumlah (kg) barang: minimal ${MIN_POS_QTY_KG.replace(".", ",")} kg dan maksimal 2 angka di belakang koma.`,
      );
      return;
    }

    if (parsedCart.stockViolationMessage) {
      setErrorMessage(parsedCart.stockViolationMessage);
      return;
    }

    requestIdRef.current ??= crypto.randomUUID?.();
    const payload = {
      requestId: requestIdRef.current,
      items: cart.map((line) => ({
        productId: line.productId,
        qtyKg: line.qtyInput,
      })),
      paidAmount: paidInput,
    };

    const clientParsed = createPosTransactionSchema.safeParse(payload);
    if (!clientParsed.success) {
      setErrorMessage(
        clientParsed.error.issues[0]?.message ?? "Periksa kembali isian transaksi.",
      );
      return;
    }

    if (new Decimal(parsedCart.totals.shortfall).greaterThan(0)) {
      setErrorMessage(
        `Uang bayar kurang ${formatRupiah(parsedCart.totals.shortfall)}.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/v1/pos/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        setErrorMessage(data?.error?.message ?? "Gagal menyimpan transaksi.");
        if (response.status === 409) {
          void fetchProducts(searchQuery);
        }
        return;
      }

      const summary = data?.transaction as PosTransactionSummary | undefined;
      if (summary) {
        setReceipt(summary);
      }
      setCart([]);
      setPaidInput("");
      await fetchProducts(searchQuery);
    } catch {
      setErrorMessage(
        "Koneksi terputus. Tekan Bayar & Simpan lagi tanpa mengubah isian. Penjualan yang sama tidak akan tercatat dua kali.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const totalDec = new Decimal(parsedCart.totals.total);
  const shortfallDec = new Decimal(parsedCart.totals.shortfall);
  const hasPaidInput = parsedCart.parsedPaid !== null;

  return (
    <div className="grid gap-6 md:grid-cols-12 md:items-start">
      <section className="space-y-4 md:col-span-6 xl:col-span-7">
        <div className="rounded-xl border border-line bg-paper p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-serif font-medium text-primary">
              Daftar Produk Aktif ({products.length})
            </h2>
            {loadingProducts ? (
              <span className="text-xs text-muted">Memuat produk...</span>
            ) : null}
          </div>
          <input
            type="search"
            aria-label="Cari produk kasir"
            placeholder="Cari nama atau kategori produk (mis. kampung)..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="mt-3 w-full rounded-md border border-edge bg-white px-3.5 py-2 text-sm text-ink outline-none focus:border-primary"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-1 xl:grid-cols-2">
          {products.map((product) => {
            const isOutOfStock = new Decimal(product.qtyKg).lessThanOrEqualTo(0);
            return (
              <article
                key={product.id}
                className="flex flex-col justify-between rounded-xl border border-line bg-paper p-4"
              >
                <div className="flex items-start gap-3">
                  {product.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.photoUrl}
                      alt={product.name}
                      onError={(event) => {
                        const img = event.currentTarget;
                        if (img.getAttribute("src") === "/products/telur-placeholder.svg") {
                          return;
                        }
                        img.src = "/products/telur-placeholder.svg";
                      }}
                      className="h-12 w-12 shrink-0 rounded-md border border-line object-cover"
                    />
                  ) : (
                    <span
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-primary"
                      aria-hidden="true"
                    >
                      <svg viewBox="0 0 64 64" className="h-7 w-7">
                        <path
                          d="M32 10C21.5 10 14 26 14 38.5C14 49 22 55 32 55C42 55 50 49 50 38.5C50 26 42.5 10 32 10Z"
                          fill="#EAD4AB"
                        />
                      </svg>
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-semibold text-ink">
                      {product.name}
                    </h3>
                    <p className="text-xs text-muted">
                      {product.category || "Telur"}
                    </p>
                    <p className="mt-1 text-sm font-bold text-primary">
                      {formatRupiah(product.pricePerKg)} / kg
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                  <span
                    className={`text-xs font-medium ${
                      isOutOfStock ? "text-red-700" : "text-soft"
                    }`}
                  >
                    Stok: {formatKg(product.qtyKg)}
                  </span>
                  <button
                    type="button"
                    disabled={isOutOfStock}
                    onClick={() => addProductToCart(product)}
                    className="rounded-md bg-primary px-3.5 py-1.5 text-xs font-semibold text-cream transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-600"
                  >
                    {isOutOfStock ? "Stok habis" : "Tambah"}
                  </button>
                </div>
              </article>
            );
          })}

          {products.length === 0 ? (
            <div className="col-span-full rounded-xl border border-line bg-paper px-5 py-8 text-center text-sm text-muted">
              Tidak ada produk aktif yang cocok dengan pencarian.
            </div>
          ) : null}
        </div>
      </section>

      <section className="space-y-4 md:col-span-6 xl:col-span-5">
        {receipt ? (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 p-5"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
              Transaksi Selesai
            </p>
            <h2 className="mt-1 text-xl font-serif font-medium text-emerald-950">
              {receipt.trxNo}
            </h2>
            <p className="text-xs text-emerald-800">
              {formatDateTimeJakarta(receipt.soldAt)}
            </p>

            <dl className="mt-4 space-y-2 border-t border-emerald-200 pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-emerald-900">Total barang</dt>
                <dd className="font-medium text-emerald-950">
                  {formatKg(receipt.totalQtyKg)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-emerald-900">Total belanja</dt>
                <dd className="font-bold text-emerald-950">
                  {formatRupiah(receipt.total)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-emerald-900">Uang bayar</dt>
                <dd className="font-medium text-emerald-950">
                  {formatRupiah(receipt.paidAmount)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-emerald-200 pt-2 text-base">
                <dt className="font-semibold text-emerald-950">Kembalian</dt>
                <dd className="font-bold text-emerald-950">
                  {formatRupiah(receipt.changeAmount)}
                </dd>
              </div>
            </dl>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={startNewTransaction}
                className="flex-1 rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-cream hover:bg-primary-hover"
              >
                Transaksi baru
              </button>
              <Link
                href={`/kasir/struk/${encodeURIComponent(receipt.trxNo)}`}
                className="inline-flex items-center justify-center rounded-md border border-emerald-300 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-950 transition-colors hover:bg-emerald-100"
              >
                Lihat struk
              </Link>
            </div>
          </div>
        ) : null}

        <form
          onSubmit={handleCheckout}
          noValidate
          className="rounded-xl border border-line bg-paper p-5"
        >
          <div className="flex items-center justify-between border-b border-line pb-3">
            <h2 className="text-lg font-serif font-medium text-primary">
              Keranjang Kasir
            </h2>
            <span className="text-xs font-medium text-muted">
              Total barang: {formatKg(parsedCart.totals.totalQtyKg)}
            </span>
          </div>

          {cart.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">
              Pilih produk di sebelah kiri untuk memulai transaksi.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {cart.map((line, index) => {
                const parsedQty = parsePosQtyKg(line.qtyInput);
                const liveProduct = productLookup.get(line.productId);
                const currentStock = liveProduct?.qtyKg ?? line.stockKg;
                const lineSubtotalPreview = parsedQty
                  ? new Decimal(parsedQty)
                      .times(liveProduct?.pricePerKg ?? line.pricePerKg)
                      .toFixed(2)
                  : null;

                return (
                  <li key={`${line.productId}-${index}`} className="py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-ink">{line.name}</p>
                        <p className="text-xs text-muted">
                          {formatRupiah(liveProduct?.pricePerKg ?? line.pricePerKg)} / kg ·
                          Stok {formatKg(currentStock)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeLine(line.productId)}
                        className="rounded-md px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        Hapus
                      </button>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Kurangi ${line.name} 0,25 kg`}
                          onClick={() =>
                            stepLineQty(line.productId, QUICK_STEP_KG.negated())
                          }
                          className="rounded-md border border-edge bg-white px-2.5 py-1 text-xs font-semibold text-primary hover:bg-sage"
                        >
                          -0,25
                        </button>
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Jumlah kg ${line.name}`}
                          value={line.qtyInput}
                          onChange={(e) =>
                            updateLineQtyInput(line.productId, e.target.value)
                          }
                          className="w-20 rounded-md border border-edge bg-white px-2.5 py-1 text-center text-sm font-medium text-ink outline-none focus:border-primary"
                        />
                        <span className="text-xs text-muted">kg</span>
                        <button
                          type="button"
                          aria-label={`Tambah ${line.name} 0,25 kg`}
                          onClick={() => stepLineQty(line.productId, QUICK_STEP_KG)}
                          className="rounded-md border border-edge bg-white px-2.5 py-1 text-xs font-semibold text-primary hover:bg-sage"
                        >
                          +0,25
                        </button>
                      </div>

                      <span className="text-sm font-semibold text-ink">
                        {lineSubtotalPreview
                          ? `Rp${formatKgValue(lineSubtotalPreview, 2).replace(/,00$/, "")}`
                          : "-"}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-3 space-y-3 border-t border-line pt-4">
            <div className="flex items-center justify-between text-base">
              <span className="font-semibold text-primary">Total</span>
              <span className="text-xl font-bold text-primary">
                {formatRupiah(parsedCart.totals.total)}
              </span>
            </div>

            <div>
              <label
                htmlFor="pos-paid-amount"
                className="block text-sm font-medium text-primary"
              >
                Uang bayar (Rp)
              </label>
              <input
                id="pos-paid-amount"
                name="paidAmount"
                type="text"
                inputMode="numeric"
                placeholder="Contoh: 50000"
                value={paidInput}
                onChange={(e) => {
                  setErrorMessage("");
                  setPaidInput(e.target.value);
                }}
                className="mt-1 w-full rounded-md border border-edge bg-white px-3.5 py-2 text-sm text-ink outline-none focus:border-primary"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {totalDec.greaterThan(0) ? (
                  <button
                    type="button"
                    onClick={() => setPaidInput(totalDec.toFixed(0))}
                    className="rounded-md border border-edge bg-tint px-2.5 py-1 text-xs font-semibold text-primary hover:bg-sage"
                  >
                    Uang Pas
                  </button>
                ) : null}
                {["20000", "50000", "100000"].map((nominal) => (
                  <button
                    key={nominal}
                    type="button"
                    onClick={() => setPaidInput(nominal)}
                    className="rounded-md border border-edge bg-white px-2.5 py-1 text-xs font-semibold text-soft hover:bg-sage"
                  >
                    {formatRupiah(nominal)}
                  </button>
                ))}
              </div>
            </div>

            {cart.length > 0 && hasPaidInput ? (
              shortfallDec.greaterThan(0) ? (
                <div className="flex items-center justify-between rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-semibold text-amber-900">
                  <span>Kekurangan bayar</span>
                  <span>Kurang {formatRupiah(parsedCart.totals.shortfall)}</span>
                </div>
              ) : (
                <div className="flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-900">
                  <span>Kembalian</span>
                  <span>{formatRupiah(parsedCart.totals.change)}</span>
                </div>
              )
            ) : null}

            {errorMessage ? (
              <p
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
              >
                {errorMessage}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={submitting || cart.length === 0}
              className="w-full rounded-md bg-primary px-4 py-3 text-sm font-semibold text-cream transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-55"
            >
              {submitting ? "Menyimpan transaksi..." : "Bayar & Simpan"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
