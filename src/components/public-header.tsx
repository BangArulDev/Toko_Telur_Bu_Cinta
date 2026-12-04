"use client";

import Link from "next/link";
import { formatKgValue } from "@/lib/format";
import { sumOnlineCartQtyKg } from "@/lib/online-cart";
import { useOnlineCart } from "./use-online-cart";

export function PublicHeader({
  activePage,
}: {
  activePage: "catalog" | "cart" | "checkout" | "received";
}) {
  const { items, ready } = useOnlineCart();
  const totalQtyKg = sumOnlineCartQtyKg(items);
  const itemCount = items.length;

  return (
    <header className="sticky top-0 z-20 border-b border-[#E5D5BE] bg-[#FFFDF9]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#4A2E1B]"
            aria-hidden="true"
          >
            <svg viewBox="0 0 64 64" className="h-7 w-7">
              <path
                d="M32 10C21.5 10 14 26 14 38.5C14 49 22 55 32 55C42 55 50 49 50 38.5C50 26 42.5 10 32 10Z"
                fill="#F5E6CC"
              />
              <ellipse cx="26" cy="27" rx="4.5" ry="7.5" fill="#FFF8EE" opacity="0.7" />
            </svg>
          </span>
          <div>
            <p className="text-base font-bold tracking-tight text-[#4A2E1B] sm:text-lg">
              Toko Telur Bu Cinta
            </p>
            <p className="text-xs text-[#7A5436]">Antar wilayah sekitar Purwodadi</p>
          </div>
        </Link>

        <nav aria-label="Navigasi toko" className="flex items-center gap-2">
          <Link
            href="/"
            className={`rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
              activePage === "catalog"
                ? "bg-[#F3E6D3] text-[#4A2E1B]"
                : "text-[#5C3D26] hover:bg-[#F3E6D3]"
            }`}
          >
            Katalog
          </Link>
          <Link
            href="/keranjang"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
              activePage === "cart"
                ? "border-[#4A2E1B] bg-[#4A2E1B] text-[#FFFDF9]"
                : "border-[#CBB18D] bg-white text-[#4A2E1B] hover:bg-[#F3E6D3]"
            }`}
          >
            <span>Keranjang</span>
            {ready && itemCount > 0 ? (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                  activePage === "cart"
                    ? "bg-[#F5E6CC] text-[#4A2E1B]"
                    : "bg-[#4A2E1B] text-[#FFFDF9]"
                }`}
              >
                {itemCount} ({formatKgValue(totalQtyKg)} kg)
              </span>
            ) : null}
          </Link>
        </nav>
      </div>
    </header>
  );
}
