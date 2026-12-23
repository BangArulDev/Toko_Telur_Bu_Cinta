import { PublicCartView } from "@/components/public-cart-view";
import { PublicFooter } from "@/components/public-footer";
import { PublicHeader } from "@/components/public-header";

export default function CartPage() {
  return (
    <div className="flex flex-1 flex-col bg-cream text-ink">
      <PublicHeader activePage="cart" />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-8 sm:px-6 md:py-12">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand">
            Pesanan Anda
          </p>
          <h1 className="mt-2 font-serif text-3xl font-medium text-primary md:text-4xl">
            Keranjang Belanja
          </h1>
          <p className="mt-1 text-sm text-muted">
            Atur berat telur dalam kelipatan 0,25 kg sebelum melanjutkan ke checkout.
          </p>
        </div>

        <PublicCartView />
      </main>

      <PublicFooter />
    </div>
  );
}
