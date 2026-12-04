import { PublicCheckoutForm } from "@/components/public-checkout-form";
import { PublicFooter } from "@/components/public-footer";
import { PublicHeader } from "@/components/public-header";

export default function CheckoutPage() {
  return (
    <div className="flex flex-1 flex-col bg-[#FBF5EC] text-[#3B2415]">
      <PublicHeader activePage="checkout" />

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 sm:py-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#4A2E1B]">
            Checkout Pesanan
          </h1>
          <p className="mt-1 text-sm text-[#6B4A31]">
            Isi data penerima untuk pengantaran wilayah sekitar Purwodadi.
          </p>
        </div>

        <PublicCheckoutForm />
      </main>

      <PublicFooter />
    </div>
  );
}
