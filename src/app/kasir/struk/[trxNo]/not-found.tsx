import Link from "next/link";

export default function ReceiptNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 items-center justify-center px-4 py-12">
      <div className="w-full rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-6 text-center shadow-sm sm:p-8">
        <h1 className="text-xl font-bold text-[#4A2E1B]">
          Struk tidak ditemukan
        </h1>
        <p className="mt-2 text-sm text-[#7A5436]">
          Nomor transaksi yang diminta tidak tersedia di database.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/kasir"
            className="rounded-xl bg-[#4A2E1B] px-4 py-2 text-sm font-semibold text-[#FBF5EC] transition-colors hover:bg-[#3A2314]"
          >
            Kembali ke Kasir
          </Link>
          <Link
            href="/kasir/riwayat"
            className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
          >
            Riwayat
          </Link>
        </div>
      </div>
    </main>
  );
}
