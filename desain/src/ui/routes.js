export const paths = {
  shop: "/",
  catalog: "/katalog",
  cashier: "/kasir",
  reports: "/laporan",
  cart: "/keranjang",
  checkout: "/checkout",
  payment: "/pembayaran",
  tracking: "/lacak",
};
export const pageForPath = path => path.startsWith("/produk/") ? "detail" : Object.keys(paths).find(key => paths[key] === path) || "shop";
