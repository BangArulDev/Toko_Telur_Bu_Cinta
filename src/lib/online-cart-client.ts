"use client";

import Decimal from "decimal.js";
import {
  LAST_ONLINE_ORDER_STORAGE_KEY,
  MAX_ONLINE_CART_ITEMS,
  MAX_ONLINE_LINE_QTY_KG,
  MAX_ONLINE_ORDER_QTY_KG,
  MIN_ONLINE_QTY_KG,
  ONLINE_CART_STORAGE_KEY,
  type OnlineCartItem,
  type OnlineOrderReceiptDto,
  parseOnlineQtyKg,
  type PublicProductDto,
  sumOnlineCartQtyKg,
} from "./online-cart";

export const CART_UPDATED_EVENT = "toko-bu-cinta:cart-updated";

const MAX_LINE_QTY_DEC = new Decimal(MAX_ONLINE_LINE_QTY_KG);
const MAX_ORDER_QTY_DEC = new Decimal(MAX_ONLINE_ORDER_QTY_KG);

function isSafeLocalPhotoUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("..")) {
    return false;
  }
  return true;
}

export function getSafeProductPhotoUrl(url: string | null | undefined): string {
  return isSafeLocalPhotoUrl(url) ? url.trim() : "/products/telur-placeholder.svg";
}

function dispatchCartUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CART_UPDATED_EVENT));
  }
}

export function readCartFromStorage(): OnlineCartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ONLINE_CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const valid: OnlineCartItem[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const productId = typeof item.productId === "string" ? item.productId.trim() : "";
      const name = typeof item.name === "string" ? item.name.trim() : "";
      const pricePerKg = typeof item.pricePerKg === "string" ? item.pricePerKg.trim() : "";
      const qtyKg = parseOnlineQtyKg(item.qtyKg);
      if (!/^\d+$/.test(productId) || !name || !/^\d+$/.test(pricePerKg) || !qtyKg) {
        continue;
      }
      valid.push({
        productId,
        name,
        pricePerKg,
        qtyKg,
        photoUrl: typeof item.photoUrl === "string" ? item.photoUrl : null,
      });
    }
    return valid;
  } catch {
    return [];
  }
}

export function writeCartToStorage(items: OnlineCartItem[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ONLINE_CART_STORAGE_KEY, JSON.stringify(items));
    dispatchCartUpdated();
  } catch {
    // Abaikan jika penyimpanan browser penuh atau diblokir
  }
}

export function clearCartStorage() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ONLINE_CART_STORAGE_KEY);
    dispatchCartUpdated();
  } catch {
    // Abaikan kesalahan penyimpanan
  }
}

export function addProductToCartStorage(
  product: PublicProductDto,
  addQtyKg: string = MIN_ONLINE_QTY_KG,
): { ok: true; items: OnlineCartItem[] } | { ok: false; message: string } {
  const validAddQty = parseOnlineQtyKg(addQtyKg);
  if (!validAddQty) {
    return { ok: false, message: "Jumlah tambah tidak valid." };
  }

  const availableStock = new Decimal(product.qtyKg);
  if (availableStock.lessThan(MIN_ONLINE_QTY_KG)) {
    return { ok: false, message: `Maaf, stok "${product.name}" sedang habis.` };
  }

  const currentItems = readCartFromStorage();
  const existingIndex = currentItems.findIndex((i) => i.productId === product.id);
  const addDec = new Decimal(validAddQty);

  const currentTotalOrderQty = sumOnlineCartQtyKg(currentItems);
  if (currentTotalOrderQty.plus(addDec).greaterThan(MAX_ORDER_QTY_DEC)) {
    return {
      ok: false,
      message: `Total berat dalam satu pesanan maksimal ${MAX_ORDER_QTY_DEC.toFixed(0)} kg.`,
    };
  }

  let nextItems: OnlineCartItem[];
  if (existingIndex >= 0) {
    const existing = currentItems[existingIndex];
    const nextQty = new Decimal(existing.qtyKg).plus(addDec);
    if (nextQty.greaterThan(MAX_LINE_QTY_DEC)) {
      return {
        ok: false,
        message: `Jumlah "${product.name}" maksimal ${MAX_LINE_QTY_DEC.toFixed(0)} kg per pesanan.`,
      };
    }
    if (nextQty.greaterThan(availableStock)) {
      return {
        ok: false,
        message: `Stok "${product.name}" hanya tersedia ${availableStock.toFixed(2).replace(".", ",")} kg.`,
      };
    }
    nextItems = currentItems.map((item, idx) =>
      idx === existingIndex
        ? {
            ...item,
            name: product.name,
            pricePerKg: product.pricePerKg,
            photoUrl: product.photoUrl,
            qtyKg: nextQty.toFixed(2),
          }
        : item,
    );
  } else {
    if (currentItems.length >= MAX_ONLINE_CART_ITEMS) {
      return {
        ok: false,
        message: `Maksimal ${MAX_ONLINE_CART_ITEMS} jenis barang dalam satu pesanan.`,
      };
    }
    if (addDec.greaterThan(availableStock)) {
      return {
        ok: false,
        message: `Stok "${product.name}" hanya tersedia ${availableStock.toFixed(2).replace(".", ",")} kg.`,
      };
    }
    nextItems = [
      ...currentItems,
      {
        productId: product.id,
        name: product.name,
        pricePerKg: product.pricePerKg,
        qtyKg: validAddQty,
        photoUrl: product.photoUrl,
      },
    ];
  }

  writeCartToStorage(nextItems);
  return { ok: true, items: nextItems };
}

export function updateCartItemQtyStorage(
  productId: string,
  nextQtyKgRaw: string,
): { ok: true; items: OnlineCartItem[] } | { ok: false; message: string } {
  const validQty = parseOnlineQtyKg(nextQtyKgRaw);
  if (!validQty) {
    return {
      ok: false,
      message: `Jumlah minimal ${MIN_ONLINE_QTY_KG.replace(".", ",")} kg, kelipatan ${MIN_ONLINE_QTY_KG.replace(".", ",")} kg, maksimal ${MAX_LINE_QTY_DEC.toFixed(0)} kg.`,
    };
  }

  const currentItems = readCartFromStorage();
  const target = currentItems.find((i) => i.productId === productId);
  if (!target) {
    return { ok: false, message: "Barang tidak ditemukan di keranjang." };
  }

  const otherQty = sumOnlineCartQtyKg(
    currentItems.filter((i) => i.productId !== productId),
  );
  if (otherQty.plus(validQty).greaterThan(MAX_ORDER_QTY_DEC)) {
    return {
      ok: false,
      message: `Total berat dalam satu pesanan maksimal ${MAX_ORDER_QTY_DEC.toFixed(0)} kg.`,
    };
  }

  const nextItems = currentItems.map((item) =>
    item.productId === productId ? { ...item, qtyKg: validQty } : item,
  );
  writeCartToStorage(nextItems);
  return { ok: true, items: nextItems };
}

export function removeCartItemStorage(productId: string): OnlineCartItem[] {
  const currentItems = readCartFromStorage();
  const nextItems = currentItems.filter((item) => item.productId !== productId);
  writeCartToStorage(nextItems);
  return nextItems;
}

export type CatalogSyncProduct = {
  id: string;
  name: string;
  pricePerKg: string;
  qtyKg: string;
  photoUrl: string | null;
};

export function syncCartWithServerCatalog(
  catalogProducts: CatalogSyncProduct[],
): { priceChanged: boolean } {
  const currentItems = readCartFromStorage();
  if (currentItems.length === 0) {
    return { priceChanged: false };
  }

  const byId = new Map(catalogProducts.map((p) => [p.id, p]));
  let anyChanged = false;
  let priceChanged = false;

  const nextItems = currentItems.map((item) => {
    const live = byId.get(item.productId);
    if (!live) return item;

    if (live.pricePerKg !== item.pricePerKg) {
      priceChanged = true;
      anyChanged = true;
    } else if (live.name !== item.name || live.photoUrl !== item.photoUrl) {
      anyChanged = true;
    }

    return {
      ...item,
      name: live.name,
      pricePerKg: live.pricePerKg,
      photoUrl: live.photoUrl,
    };
  });

  if (anyChanged) {
    writeCartToStorage(nextItems);
  }

  return { priceChanged };
}

export function saveLastOrderReceipt(order: OnlineOrderReceiptDto) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      LAST_ONLINE_ORDER_STORAGE_KEY,
      JSON.stringify(order),
    );
  } catch {
    // Abaikan jika sessionStorage tidak tersedia
  }
}

export function readLastOrderReceipt(): OnlineOrderReceiptDto | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(LAST_ONLINE_ORDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.orderNo !== "string" || !record.orderNo) return null;
    return parsed as OnlineOrderReceiptDto;
  } catch {
    return null;
  }
}
