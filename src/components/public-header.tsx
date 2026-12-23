"use client";

import Link from "next/link";
import { formatKgValue } from "@/lib/format";
import { sumOnlineCartQtyKg } from "@/lib/online-cart";
import { Brand } from "./brand";
import { useOnlineCart } from "./use-online-cart";

export function PublicHeader({
  activePage,
}: {
  activePage: "catalog" | "cart" | "checkout" | "received" | "track";
}) {
  const { items, ready } = useOnlineCart();
  const totalQtyKg = sumOnlineCartQtyKg(items);
  const itemCount = items.length;

  return (
    <>
      <p className="bg-primary px-4 py-2 text-center text-[11px] tracking-[0.06em] text-paper">
        Telur segar untuk meja makan Anda
      </p>
      <header className="sticky top-0 z-20 border-b border-line bg-cream/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" aria-label="Toko Telur Bu Cinta, ke halaman depan">
            <Brand />
          </Link>

          <nav aria-label="Navigasi toko" className="flex items-center gap-1 sm:gap-2">
            <Link
              href="/"
              className={`rounded-md px-2 py-2 sm:px-3 text-sm font-semibold transition-colors ${
                activePage === "catalog"
                  ? "bg-sage text-primary"
                  : "text-soft hover:bg-sage"
              }`}
            >
              Katalog
            </Link>
            <Link
              href="/lacak"
              className={`hidden rounded-md px-3 py-2 text-sm font-semibold transition-colors sm:block ${
                activePage === "track"
                  ? "bg-sage text-primary"
                  : "text-soft hover:bg-sage"
              }`}
            >
              Lacak Pesanan
            </Link>
            <Link
              href="/keranjang"
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-2 sm:px-3 text-sm font-semibold transition-colors ${
                activePage === "cart"
                  ? "border-primary bg-primary text-paper"
                  : "border-edge bg-white text-primary hover:bg-sage"
              }`}
            >
              <span>Keranjang</span>
              {ready && itemCount > 0 ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs whitespace-nowrap font-bold tabular-nums ${
                    activePage === "cart"
                      ? "bg-sage text-primary"
                      : "bg-primary text-paper"
                  }`}
                >
                  {itemCount}
                  <span className="hidden sm:inline">
                    {" "}
                    ({formatKgValue(totalQtyKg)} kg)
                  </span>
                </span>
              ) : null}
            </Link>
          </nav>
        </div>
      </header>
    </>
  );
}
