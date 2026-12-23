export const ORDER_STATUS_LABELS: Record<string, string> = {
  pending_payment: "Menunggu Pembayaran",
  paid: "Sudah Dibayar",
  processing: "Diproses",
  ready: "Siap / Dikirim",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  expired: "Kedaluwarsa",
};

/** Label untuk staf. Pesanan COD tidak menunggu pembayaran, tetapi menunggu diproses. */
export function getStaffOrderStatusLabel(status: string, paymentMethod: string): string {
  if (status === "pending_payment" && paymentMethod === "cod") {
    return "Menunggu Diproses";
  }
  return ORDER_STATUS_LABELS[status] ?? status;
}
