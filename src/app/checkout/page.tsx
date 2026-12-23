import { PublicCheckoutForm } from "@/components/public-checkout-form";
import { PublicFooter } from "@/components/public-footer";
import { PublicHeader } from "@/components/public-header";

export default function CheckoutPage() {
  return (
    <div className="flex flex-1 flex-col bg-cream text-ink">
      <PublicHeader activePage="checkout" />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-8 sm:px-6 md:py-12">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand">
            Pesanan Anda
          </p>
          <h1 className="mt-2 font-serif text-3xl font-medium text-primary md:text-4xl">
            Checkout Pesanan
          </h1>
          <p className="mt-1 text-sm text-muted">
            Isi data penerima untuk pengantaran wilayah sekitar Purwodadi.
          </p>
        </div>

        <PublicCheckoutForm />
      </main>

      <PublicFooter />
    </div>
  );
}
