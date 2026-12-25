"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { StaffRole } from "@/lib/auth";
import { NewOrderBadge } from "./new-order-badge";

const ADMIN_LINKS = [
  { href: "/admin", label: "Dasbor" },
  { href: "/admin/pesanan", label: "Pesanan" },
  { href: "/admin/produk", label: "Produk" },
  { href: "/admin/stok", label: "Stok" },
  { href: "/admin/laporan", label: "Laporan" },
  { href: "/admin/pengaturan", label: "Pengaturan" },
  { href: "/admin/akun", label: "Akun" },
];

const CASHIER_LINKS = [
  { href: "/kasir", label: "Kasir" },
  { href: "/kasir/riwayat", label: "Riwayat" },
];

export function StaffNav({ role }: { role: StaffRole }) {
  const pathname = usePathname();
  const links =
    role === "admin" ? [...ADMIN_LINKS, ...CASHIER_LINKS] : CASHIER_LINKS;
  // Halaman struk dibuka dari riwayat, jadi menu Riwayat yang ditandai
  const current = pathname.startsWith("/kasir/struk")
    ? "/kasir/riwayat"
    : pathname;

  return (
    <nav
      aria-label="Menu staf"
      className={`grid gap-1 lg:flex lg:flex-col lg:gap-1 ${
        role === "admin" ? "grid-cols-3 sm:grid-cols-5" : "grid-cols-2"
      }`}
    >
      {links.map((link) => {
        const selected = current === link.href;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={selected ? "page" : undefined}
            className={`flex min-h-11 items-center justify-center rounded-md px-1 text-xs transition-colors lg:justify-start lg:px-4 lg:text-sm ${
              selected
                ? "bg-primary font-semibold text-paper"
                : "text-muted hover:bg-sage hover:text-primary"
            }`}
          >
            {link.label}
            {link.href === "/admin/pesanan" ? <NewOrderBadge /> : null}
          </Link>
        );
      })}
    </nav>
  );
}
