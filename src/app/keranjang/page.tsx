import { PublicCartView } from "@/components/public-cart-view";
import { PublicFooter } from "@/components/public-footer";
import { PublicHeader } from "@/components/public-header";

export default function CartPage() {
  return (
    <div className="flex flex-1 flex-col bg-[#FBF5EC] text-[#3B2415]">
      <PublicHeader activePage="cart" />

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 sm:py-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#4A2E1B]">
            Keranjang Belanja
          </h1>
          <p className="mt-1 text-sm text-[#6B4A31]">
            Atur berat telur dalam kelipatan 0,25 kg sebelum melanjutkan ke checkout.
          </p>
        </div>

        <PublicCartView />
      </main>

      <PublicFooter />
    </div>
  );
}
