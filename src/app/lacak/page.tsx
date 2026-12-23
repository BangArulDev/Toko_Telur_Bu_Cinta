import type { Metadata } from "next";
import { PublicFooter } from "@/components/public-footer";
import { PublicHeader } from "@/components/public-header";
import { PublicOrderTracker } from "@/components/public-order-tracker";

export const metadata: Metadata = {
  title: "Lacak Pesanan - Toko Telur Bu Cinta",
};

export default function TrackOrderPage() {
  return (
    <div className="flex flex-1 flex-col bg-cream text-ink">
      <PublicHeader activePage="track" />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10">
        <div>
          <h1 className="font-serif text-3xl font-medium text-primary">
            Lacak Pesanan
          </h1>
          <p className="mt-2 text-sm text-muted">
            Masukkan nomor pesanan dan nomor telepon yang dipakai saat memesan.
          </p>
        </div>
        <PublicOrderTracker />
      </main>
      <PublicFooter />
    </div>
  );
}
