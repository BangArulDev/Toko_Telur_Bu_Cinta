import Decimal from "decimal.js";

/** Aturan tunggal "Stok sedikit": produk aktif dengan stok <= ambang. */
export function isLowStock(
  product: { isActive: boolean; qtyKg: string; thresholdKg: string | null },
  globalThresholdKg: string,
): boolean {
  return (
    product.isActive &&
    new Decimal(product.qtyKg).lessThanOrEqualTo(
      product.thresholdKg ?? globalThresholdKg,
    )
  );
}
