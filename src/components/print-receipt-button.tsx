"use client";

export function PrintReceiptButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-cream transition-colors hover:bg-primary-hover"
    >
      Cetak
    </button>
  );
}
