import { PublicFooter } from "@/components/public-footer";
import { PublicHeader } from "@/components/public-header";
import { PublicOrderReceived } from "@/components/public-order-received";

export default function OrderReceivedPage() {
  return (
    <div className="flex flex-1 flex-col bg-[#FBF5EC] text-[#3B2415]">
      <PublicHeader activePage="received" />

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-4 py-6 sm:px-6 sm:py-10">
        <PublicOrderReceived />
      </main>

      <PublicFooter />
    </div>
  );
}
