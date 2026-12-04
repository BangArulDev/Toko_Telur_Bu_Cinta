"use client";

export function PrintReceiptButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-xl bg-[#4A2E1B] px-4 py-2 text-sm font-semibold text-[#FBF5EC] transition-colors hover:bg-[#3A2314]"
    >
      Cetak
    </button>
  );
}
