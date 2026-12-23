import Link from "next/link";

export function AdminForbidden() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 items-center justify-center px-6 py-12">
      <div className="w-full rounded-2xl border border-line bg-paper p-8 text-center">
        <h1 className="text-2xl font-serif font-medium text-primary">
          Tidak punya akses
        </h1>
        <p className="mt-2 text-sm text-muted">
          Halaman ini hanya dapat dibuka oleh admin.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Link
            href="/kasir"
            className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-cream transition-colors hover:bg-primary-hover"
          >
            Kembali ke Kasir
          </Link>
        </div>
      </div>
    </main>
  );
}
