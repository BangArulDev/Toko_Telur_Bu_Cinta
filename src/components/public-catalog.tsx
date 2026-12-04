"use client";

import Decimal from "decimal.js";
import Link from "next/link";
import { useMemo, useState } from "react";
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

export function PublicCatalog({
  initialProducts,
}: {
  initialProducts: PublicProductDto[];
}) {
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
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            notice.kind === "error"
              ? "border-[#D98276] bg-[#FDF1EF] text-[#8F291E]"
              : "border-[#B9D8B4] bg-[#F2F9F0] text-[#285A24]"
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

      {initialProducts.length === 0 ? (
        <section className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-8 text-center shadow-sm">
          <h2 className="text-lg font-bold text-[#4A2E1B]">
            Produk belum tersedia
          </h2>
          <p className="mt-2 text-sm text-[#6B4A31]">
            Silakan kembali beberapa saat lagi untuk melihat daftar telur terbaru.
          </p>
        </section>
      ) : (
        <section
          aria-label="Daftar produk telur"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {initialProducts.map((product) => {
            const stockDec = new Decimal(product.qtyKg);
            const isOutOfStock = stockDec.lessThan(MIN_ONLINE_QTY_KG);
            const inCartQty = cartQtyByProductId.get(product.id);
            const photoSrc = getSafeProductPhotoUrl(product.photoUrl);

            return (
              <article
                key={product.id}
                className="flex flex-col justify-between rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-4 shadow-sm"
              >
                <div>
                  <div className="relative overflow-hidden rounded-xl border border-[#E5D5BE] bg-[#FBF5EC]">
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
                      className="h-44 w-full object-cover"
                    />
                    {isOutOfStock ? (
                      <span className="absolute top-2.5 right-2.5 rounded-full bg-[#9E2A2B] px-3 py-1 text-xs font-bold text-white shadow-sm">
                        Habis
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-3.5">
                    {product.category ? (
                      <p className="text-xs font-medium text-[#7A5436]">
                        {product.category}
                      </p>
                    ) : null}
                    <h2 className="mt-0.5 text-lg font-bold text-[#4A2E1B]">
                      {product.name}
                    </h2>
                    {product.description ? (
                      <p className="mt-1 text-sm text-[#6B4A31]">
                        {product.description}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4 border-t border-[#F0E3D1] pt-3.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-lg font-bold text-[#4A2E1B] tabular-nums">
                      {formatRupiah(product.pricePerKg)}
                      <span className="text-xs font-normal text-[#7A5436]"> / kg</span>
                    </p>
                    <p
                      className={`text-xs font-semibold ${
                        isOutOfStock ? "text-[#9E2A2B]" : "text-[#5C3D26]"
                      }`}
                    >
                      {isOutOfStock
                        ? "Habis"
                        : `Stok: ${formatKgValue(product.qtyKg)} kg`}
                    </p>
                  </div>

                  {inCartQty ? (
                    <p className="mt-2 text-xs font-medium text-[#285A24]">
                      Di keranjang: {formatKgValue(inCartQty)} kg
                    </p>
                  ) : null}

                  <button
                    type="button"
                    disabled={isOutOfStock}
                    onClick={() => handleAdd(product)}
                    className={`mt-3 w-full rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                      isOutOfStock
                        ? "cursor-not-allowed border border-[#E5D5BE] bg-[#F3ECE2] text-[#9B8573]"
                        : "bg-[#4A2E1B] text-[#FFFDF9] hover:bg-[#3A2314] active:bg-[#2F1B0F]"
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
          className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#CBB18D] bg-[#4A2E1B] px-4 py-3 text-[#FFFDF9] shadow-lg"
        >
          <div>
            <p className="text-xs text-[#F5E6CC]">
              {cartItems.length} jenis barang • {formatKgValue(cartTotals.totalQtyKg)} kg
            </p>
            <p className="text-base font-bold tabular-nums">
              Total: {formatRupiah(cartTotals.total)}
            </p>
          </div>
          <Link
            href="/keranjang"
            className="rounded-xl bg-[#F5E6CC] px-4 py-2.5 text-sm font-bold text-[#4A2E1B] transition-colors hover:bg-[#FFFDF9]"
          >
            Buka Keranjang
          </Link>
        </aside>
      ) : null}
    </div>
  );
}
