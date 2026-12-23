// Satu produk saja: pembeli memilih beratnya sendiri, jadi stok tidak terpecah
export const SEED_PRODUCTS = [
  {
    name: "Telur Ayam",
    category: "Telur Ayam",
    description: "Telur ayam segar, dijual per kg dengan kelipatan 0,25 kg",
  },
] as const;

export const SEED_PRODUCT_NAMES = SEED_PRODUCTS.map((item) => item.name);

export const INITIAL_STOCK_KG = "70.00";
