import { connection } from "next/server";
import { Suspense } from "react";
import { PublicCatalog } from "@/components/public-catalog";
import { PublicFooter } from "@/components/public-footer";
import { PublicHeader } from "@/components/public-header";
import { listPublicActiveProducts } from "@/lib/orders";

async function CatalogContent() {
  await connection();
  const products = await listPublicActiveProducts();
  return <PublicCatalog initialProducts={products} />;
}

export default function HomePage() {
  return (
    <div className="flex flex-1 flex-col bg-[#FBF5EC] text-[#3B2415]">
      <PublicHeader activePage="catalog" />

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        <section className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-5 shadow-sm sm:p-6">
          <h1 className="text-2xl font-bold tracking-tight text-[#4A2E1B] sm:text-3xl">
            Belanja Telur Segar
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#6B4A31] sm:text-base">
            Pilih produk telur sesuai kebutuhan Anda mulai dari seperempat kilogram
            (0,25 kg). Pengantaran khusus wilayah sekitar Purwodadi tanpa biaya ongkos
            kirim.
          </p>
        </section>

        <Suspense
          fallback={
            <div className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-8 text-center text-sm text-[#7A5436]">
              Memuat daftar produk...
            </div>
          }
        >
          <CatalogContent />
        </Suspense>
      </main>

      <PublicFooter />
    </div>
  );
}
