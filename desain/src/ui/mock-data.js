// Seluruh data tiruan untuk pratinjau tampilan. Tidak digunakan sebagai basis data.
export const mockData = {
  store: { name: "Toko Telur Bu Cinta", address: "Jl. Melati No. 12", hours: "Buka setiap hari, 07.00–17.00", shippingFee: 8000, bank: "BCA", account: "0000000000", accountName: "Toko Telur Bu Cinta", paymentNotice: "Pastikan nomor rekening dan nama penerima sesuai sebelum membayar." },
  products: [
    { id: "telur-ayam", name: "Telur Ayam Segar", description: "Telur ayam pilihan dengan cangkang bersih dan utuh. Cocok untuk masakan sehari-hari dan membuat kue.", price: 29000, cost: 24500, stock: 42.5, minimum: 10, active: true },
    { id: "telur-kampung", name: "Telur Ayam Kampung", description: "Telur ayam kampung pilihan, disortir sebelum dikemas agar sampai dalam keadaan baik.", price: 48000, cost: 41000, stock: 8.25, minimum: 10, active: true },
    { id: "telur-bebek", name: "Telur Bebek", description: "Telur bebek segar dengan kuning telur yang kaya rasa. Cocok untuk aneka masakan dan telur asin.", price: 38000, cost: 32000, stock: 16, minimum: 5, active: true },
  ],
  stockHistory: [
    { id: "s1", date: "2026-11-29T08:30:00", productId: "telur-ayam", type: "Restok", before: 22.5, after: 42.5, reason: "Kiriman telur pagi", actor: "Admin" },
    { id: "s2", date: "2026-11-28T16:00:00", productId: "telur-kampung", type: "Koreksi", before: 8.75, after: 8.25, reason: "Telur pecah saat pemeriksaan", actor: "Admin" },
  ],
  order: { number: "BC-20261129-001", phone: "081234567890", name: "Sari", status: "Menunggu pembayaran", fulfillment: "pickup", items: [{ productId: "telur-ayam", quantity: 1.5 }], fee: 0, total: 43500, date: "2026-11-29", timeline: ["Pesanan diterima", "Menunggu pembayaran"] },
  reports: [
    { number: "TRX-001", date: "2026-11-29", productId: "telur-ayam", quantity: 2, revenue: 58000, cost: 49000 },
    { number: "TRX-002", date: "2026-11-29", productId: "telur-kampung", quantity: 1.5, revenue: 72000, cost: 61500 },
    { number: "TRX-003", date: "2026-11-28", productId: "telur-bebek", quantity: 3, revenue: 114000, cost: 96000 },
  ],
};
