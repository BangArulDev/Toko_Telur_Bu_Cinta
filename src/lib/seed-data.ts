export const SEED_PRODUCTS = [
  { name: "Telur Ayam 1/4 kg", category: "Telur Ayam", description: "Kemasan 0,25 kg" },
  { name: "Telur Ayam 1/2 kg", category: "Telur Ayam", description: "Kemasan 0,5 kg" },
  { name: "Telur Ayam 1 kg", category: "Telur Ayam", description: "Kemasan 1 kg" },
  { name: "Telur Ayam 2 kg", category: "Telur Ayam", description: "Kemasan 2 kg" },
  { name: "Telur Ayam 3 kg", category: "Telur Ayam", description: "Kemasan 3 kg" },
  { name: "Telur Ayam 4 kg", category: "Telur Ayam", description: "Kemasan 4 kg" },
  { name: "Telur Ayam 5 kg", category: "Telur Ayam", description: "Kemasan 5 kg" },
] as const;

export const SEED_PRODUCT_NAMES = SEED_PRODUCTS.map((item) => item.name);

export const INITIAL_STOCK_KG = "10.00";
