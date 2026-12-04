import Link from "next/link";
import { Suspense } from "react";
import { KasirPos } from "@/components/kasir-pos";
import { LogoutButton } from "@/components/logout-button";
import { requirePageRole } from "@/lib/dal";
import { listPosActiveProducts } from "@/lib/pos";

async function CashierContent() {
  const access = await requirePageRole(["cashier", "admin"]);
  const initialProducts = await listPosActiveProducts();

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] px-6 py-5 shadow-sm">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#7A5436]">
            Kasir aktif: {access.user.name}
          </p>
          <h1 className="mt-0.5 text-2xl font-bold text-[#4A2E1B]">
            Kasir Toko Telur Bu Cinta
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/kasir/riwayat"
            className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
          >
            Riwayat
          </Link>
          <LogoutButton />
        </div>
      </header>

      <KasirPos initialProducts={initialProducts} />
    </main>
  );
}

export default function CashierPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-6 py-10 text-sm text-[#7A5436]">
          Memeriksa sesi...
        </main>
      }
    >
      <CashierContent />
    </Suspense>
  );
}
