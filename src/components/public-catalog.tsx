"use client";

import Decimal from "decimal.js";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { formatKgValue, formatRupiah } from "@/lib/format";
import {
  MIN_ONLINE_QTY_KG,
  type PublicProductDto,
} from "@/lib/online-cart";
import {
  addProductToCartStorage,
  getSafeProductPhotoUrl,
} from "@/lib/online-cart-client";
import { calculatePosTotals } from "@/lib/pos-calc";
import { useOnlineCart } from "./use-online-cart";
import { useVisiblePolling } from "./use-visible-polling";

const STOCK_REFRESH_MS = 15000;

export function PublicCatalog({
  initialProducts,
}: {
  initialProducts: PublicProductDto[];
}) {
  const [products, setProducts] = useState(initialProducts);
  const refreshProducts = useCallback(async () => {
    try {
      const response = await fetch("/api/v1/catalog", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { products?: PublicProductDto[] };
      if (Array.isArray(data.products)) setProducts(data.products);
    } catch {
      // Data terakhir tetap tampil; percobaan berikutnya memperbaruinya
    }
  }, []);
  useVisiblePolling(refreshProducts, STOCK_REFRESH_MS);

  const { items: cartItems, ready } = useOnlineCart();
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null,
  );

  const cartQtyByProductId = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of cartItems) {
      map.set(item.productId, item.qtyKg);
    }
    return map;
  }, [cartItems]);

  const cartTotals = useMemo(() => {
    return calculatePosTotals(
      cartItems.map((item) => ({
        qtyKg: item.qtyKg,
        unitPrice: item.pricePerKg,
      })),
    );
  }, [cartItems]);

  const minLabel = formatKgValue(MIN_ONLINE_QTY_KG);

  function handleAdd(product: PublicProductDto) {
    const result = addProductToCartStorage(product, MIN_ONLINE_QTY_KG);
    if (!result.ok) {
      setNotice({ kind: "error", text: result.message });
      return;
    }
    setNotice({
      kind: "ok",
      text: `${product.name} (${minLabel} kg) ditambahkan ke keranjang.`,
    });
  }

  return (
    <div className="flex flex-col gap-5">
      {notice ? (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            notice.kind === "error"
              ? "border-danger-line bg-danger-soft text-danger"
              : "border-success-line bg-success-soft text-success"
          }`}
        >
          <span>{notice.text}</span>
          {notice.kind === "ok" ? (
            <Link
              href="/keranjang"
              className="font-semibold underline underline-offset-2"
            >
              Lihat Keranjang
            </Link>
          ) : null}
        </div>
      ) : null}

      {products.length === 0 ? (
        <section className="rounded-xl border border-line bg-paper p-8 text-center">
          <h2 className="text-lg font-serif font-medium text-primary">
            Produk belum tersedia
          </h2>
          <p className="mt-2 text-sm text-muted">
            Silakan kembali beberapa saat lagi untuk melihat daftar telur terbaru.
          </p>
        </section>
      ) : (
        <section
          aria-label="Daftar produk telur"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {products.map((product) => {
            const stockDec = new Decimal(product.qtyKg);
            const isOutOfStock = stockDec.lessThan(MIN_ONLINE_QTY_KG);
            const inCartQty = cartQtyByProductId.get(product.id);
            const photoSrc = getSafeProductPhotoUrl(product.photoUrl);

            return (
              <article
                key={product.id}
                className="flex flex-col justify-between overflow-hidden rounded-xl border border-line bg-paper"
              >
                <div>
                  <div className="relative bg-cream">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photoSrc}
                      alt={product.name}
                      onError={(event) => {
                        const img = event.currentTarget;
                        if (
                          img.getAttribute("src") === "/products/telur-placeholder.svg"
                        ) {
                          return;
                        }
                        img.src = "/products/telur-placeholder.svg";
                      }}
                      className="aspect-[1.5] w-full object-cover"
                    />
                    {isOutOfStock ? (
                      <span className="absolute top-2.5 right-2.5 rounded-full bg-danger px-3 py-1 text-xs font-bold text-white">
                        Habis
                      </span>
                    ) : null}
                  </div>

                  <div className="px-5 pt-5">
                    {product.category ? (
                      <p className="text-xs font-medium text-muted">
                        {product.category}
                      </p>
                    ) : null}
                    <h2 className="mt-1 text-xl font-serif font-medium text-primary">
                      {product.name}
                    </h2>
                    {product.description ? (
                      <p className="mt-1 text-sm text-muted">
                        {product.description}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="mx-5 mt-4 border-t border-line pt-3.5 pb-5">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-lg font-bold text-primary tabular-nums">
                      {formatRupiah(product.pricePerKg)}
                      <span className="text-xs font-normal text-muted"> / kg</span>
                    </p>
                    <p
                      className={`text-xs font-semibold ${
                        isOutOfStock
                          ? "text-danger"
                          : product.isLowStock
                            ? "text-[#8A5300]"
                            : "text-soft"
                      }`}
                    >
                      {isOutOfStock
                        ? "Habis"
                        : `${product.isLowStock ? "Stok terbatas" : "Tersedia"}: ${formatKgValue(product.qtyKg)} kg`}
                    </p>
                  </div>

                  {inCartQty ? (
                    <p className="mt-2 text-xs font-medium text-success">
                      Di keranjang: {formatKgValue(inCartQty)} kg
                    </p>
                  ) : null}

                  <button
                    type="button"
                    disabled={isOutOfStock}
                    onClick={() => handleAdd(product)}
                    className={`mt-3 w-full rounded-md px-4 py-2.5 text-sm font-semibold transition-colors ${
                      isOutOfStock
                        ? "cursor-not-allowed border border-line bg-tint text-faint"
                        : "bg-primary text-paper hover:bg-primary-hover active:bg-primary-hover"
                    }`}
                  >
                    {isOutOfStock ? "Habis" : `+ Tambah (${minLabel} kg)`}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {ready && cartItems.length > 0 ? (
        <aside
          aria-label="Ringkasan keranjang"
          className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-primary px-4 py-3 text-paper shadow-lg"
        >
          <div>
            <p className="text-xs text-sage">
              {cartItems.length} jenis barang • {formatKgValue(cartTotals.totalQtyKg)} kg
            </p>
            <p className="text-base font-bold tabular-nums">
              Total: {formatRupiah(cartTotals.total)}
            </p>
          </div>
          <Link
            href="/keranjang"
            className="rounded-md bg-sage px-4 py-2.5 text-sm font-bold text-primary transition-colors hover:bg-paper"
          >
            Buka Keranjang
          </Link>
        </aside>
      ) : null}
    </div>
  );
}
