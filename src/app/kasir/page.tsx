import { Suspense } from "react";
import { LogoutButton } from "@/components/logout-button";
import { requirePageRole } from "@/lib/dal";

async function CashierContent() {
  await requirePageRole(["cashier", "admin"]);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-6 py-10">
      <div className="flex items-center justify-between rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] px-6 py-5 shadow-sm">
        <h1 className="text-2xl font-bold text-[#4A2E1B]">
          Kasir Toko Telur Bu Cinta
        </h1>
        <LogoutButton />
      </div>
    </main>
  );
}

export default function CashierPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center px-6 py-10 text-sm text-[#7A5436]">
          Memeriksa sesi...
        </main>
      }
    >
      <CashierContent />
    </Suspense>
  );
}
