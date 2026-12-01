import Link from "next/link";
import { LogoutButton } from "./logout-button";

export function AdminForbidden() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 items-center justify-center px-6 py-12">
      <div className="w-full rounded-3xl border border-[#E5D5BE] bg-[#FFFDF9] p-8 text-center shadow-sm">
        <h1 className="text-2xl font-bold text-[#4A2E1B]">
          Tidak punya akses
        </h1>
        <p className="mt-2 text-sm text-[#7A5436]">
          Halaman ini hanya dapat dibuka oleh admin.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Link
            href="/kasir"
            className="rounded-xl bg-[#4A2E1B] px-4 py-2 text-sm font-semibold text-[#FBF5EC] transition-colors hover:bg-[#3A2314]"
          >
            Kembali ke Kasir
          </Link>
          <LogoutButton />
        </div>
      </div>
    </main>
  );
}
