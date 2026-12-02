// Seluruh data tiruan untuk pratinjau tampilan. Tidak digunakan sebagai basis data.
export const mockData = {
  store: {
    name: "Toko Telur Bu Cinta",
    address: "Jl. Melati No. 12",
    hours: "Buka setiap hari, 07.00–17.00",
    shippingFee: 8000,
    bank: "BCA",
    account: "0000000000",
    accountName: "Toko Telur Bu Cinta",
    paymentNotice: "Pastikan nomor rekening dan nama penerima sesuai sebelum membayar.",
  },
  products: [
    { id: "telur-ayam", name: "Telur Ayam Segar", description: "Telur ayam pilihan dengan cangkang bersih dan utuh. Cocok untuk masakan sehari-hari dan membuat kue.", price: 29000, cost: 24500, stock: 42.5, minimum: 10, active: true },
    { id: "telur-kampung", name: "Telur Ayam Kampung", description: "Telur ayam kampung pilihan, disortir sebelum dikemas agar sampai dalam keadaan baik.", price: 48000, cost: 41000, stock: 8.25, minimum: 10, active: true },
    { id: "telur-bebek", name: "Telur Bebek", description: "Telur bebek segar dengan kuning telur yang kaya rasa. Cocok untuk aneka masakan dan telur asin.", price: 38000, cost: 32000, stock: 16, minimum: 5, active: true },
  ],
  order: { number: "BC-20261129-001", phone: "081234567890", name: "Sari", status: "Menunggu pembayaran", fulfillment: "pickup", items: [{ productId: "telur-ayam", quantity: 1.5 }], fee: 0, total: 43500, date: "2026-11-29", timeline: ["Pesanan diterima", "Menunggu pembayaran"] },
  reports: [
    { number: "TRX-001", date: "2026-11-25", productId: "telur-ayam", quantity: 2.5, revenue: 72500, cost: 61250 },
    { number: "TRX-002", date: "2026-11-25", productId: "telur-bebek", quantity: 1.5, revenue: 57000, cost: 48000 },
    { number: "TRX-003", date: "2026-11-26", productId: "telur-kampung", quantity: 1, revenue: 48000, cost: 41000 },
    { number: "TRX-004", date: "2026-11-27", productId: "telur-ayam", quantity: 3, revenue: 87000, cost: 73500 },
    { number: "TRX-005", date: "2026-11-28", productId: "telur-bebek", quantity: 3, revenue: 114000, cost: 96000 },
    { number: "TRX-006", date: "2026-11-29", productId: "telur-ayam", quantity: 2, revenue: 58000, cost: 49000 },
    { number: "TRX-007", date: "2026-11-29", productId: "telur-kampung", quantity: 1.5, revenue: 72000, cost: 61500 },
    { number: "TRX-008", date: "2026-12-01", productId: "telur-ayam", quantity: 2.5, revenue: 72500, cost: 61250 },
    { number: "TRX-009", date: "2026-12-01", productId: "telur-bebek", quantity: 2, revenue: 76000, cost: 64000 },
    { number: "TRX-010", date: "2026-12-02", productId: "telur-kampung", quantity: 2, revenue: 96000, cost: 82000 },
    { number: "TRX-011", date: "2026-12-02", productId: "telur-ayam", quantity: 4, revenue: 116000, cost: 98000 },
    { number: "TRX-012", date: "2026-12-03", productId: "telur-bebek", quantity: 1, revenue: 38000, cost: 32000 },
  ],
};
