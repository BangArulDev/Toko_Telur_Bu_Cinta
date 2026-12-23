import { connection } from "next/server";
import { Suspense } from "react";
import { EggArt } from "@/components/egg-art";
import { PublicCatalog } from "@/components/public-catalog";
import { PublicFooter } from "@/components/public-footer";
import { PublicHeader } from "@/components/public-header";
import { StoreInfo } from "@/components/store-info";
import { expireOverdueOrdersOnVisit } from "@/lib/order-expiry";
import { listPublicActiveProducts } from "@/lib/orders";

async function CatalogContent() {
  await connection();
  await expireOverdueOrdersOnVisit();
  const products = await listPublicActiveProducts();
  return <PublicCatalog initialProducts={products} />;
}

async function StoreInfoContent() {
  await connection();
  return <StoreInfo />;
}

export default function HomePage() {
  return (
    <div className="flex flex-1 flex-col bg-cream text-ink">
      <PublicHeader activePage="catalog" />

      <main className="flex-1">
        <section className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 sm:px-6 md:grid-cols-2 md:gap-12 md:py-14">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand">
              Segar setiap hari
            </p>
            <h1 className="mt-3 font-serif text-5xl leading-[1.1] font-medium text-primary lg:text-6xl">
              Telur pilihan,
              <br />
              <em className="font-normal text-accent">dari Bu Cinta.</em>
            </h1>
            <p className="mt-5 max-w-md leading-relaxed text-muted">
              Pilih telur sesuai kebutuhan Anda, mulai dari seperempat kilogram
              (0,25 kg). Diantar ke wilayah sekitar Purwodadi tanpa ongkos kirim.
            </p>
            <a
              href="#produk"
              className="mt-6 inline-flex min-h-11 items-center rounded-md bg-primary px-5 text-sm font-semibold text-paper transition-colors hover:bg-primary-hover"
            >
              Lihat daftar telur
            </a>
          </div>
          <EggArt className="mx-auto aspect-square w-full max-w-56 rounded-full md:max-w-96" />
        </section>

        <ul className="mx-auto grid max-w-5xl gap-2 border-y border-line px-4 py-5 text-center text-sm text-muted sm:grid-cols-3">
          <li>Cangkang bersih dan utuh</li>
          <li>Berat sesuai pesanan</li>
          <li>Dikemas dengan hati-hati</li>
        </ul>

        <section
          id="produk"
          className="mx-auto flex w-full max-w-6xl scroll-mt-24 flex-col gap-6 px-4 py-10 sm:px-6 md:py-14"
        >
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand">
              Pilihan kami
            </p>
            <h2 className="mt-2 font-serif text-3xl font-medium text-primary">
              Telur untuk setiap kebutuhan
            </h2>
          </div>

          <Suspense
            fallback={
              <div className="rounded-xl border border-line bg-paper p-8 text-center text-sm text-muted">
                Memuat daftar produk...
              </div>
            }
          >
            <CatalogContent />
          </Suspense>
        </section>

        <Suspense fallback={null}>
          <StoreInfoContent />
        </Suspense>
      </main>

      <PublicFooter />
    </div>
  );
}
