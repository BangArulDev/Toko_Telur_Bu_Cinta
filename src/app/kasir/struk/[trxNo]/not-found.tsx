import Link from "next/link";

export default function ReceiptNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 items-center justify-center px-4 py-12">
      <div className="w-full rounded-xl border border-line bg-paper p-6 text-center sm:p-8">
        <h1 className="text-xl font-serif font-medium text-primary">
          Struk tidak ditemukan
        </h1>
        <p className="mt-2 text-sm text-muted">
          Nomor transaksi yang diminta tidak tersedia di database.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/kasir"
            className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-cream transition-colors hover:bg-primary-hover"
          >
            Kembali ke Kasir
          </Link>
          <Link
            href="/kasir/riwayat"
            className="rounded-md border border-edge bg-white px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-sage"
          >
            Riwayat
          </Link>
        </div>
      </div>
    </main>
  );
}
