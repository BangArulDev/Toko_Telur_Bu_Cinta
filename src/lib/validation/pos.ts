import Decimal from "decimal.js";
import { z } from "zod";

export const MIN_POS_QTY_KG = "0.01";
const MAX_POS_QTY_KG = "9999999999.99";
const MAX_RUPIAH = "99999999999999";

function normalizeText(value: unknown): string {
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value.trim();
  return "";
}

export function parsePosQtyKg(value: unknown): string | null {
  const text = normalizeText(value).replace(",", ".");
  if (!text || !/^\d+(?:\.\d{1,2})?$/.test(text)) {
    return null;
  }

  let dec: Decimal;
  try {
    dec = new Decimal(text);
  } catch {
    return null;
  }

  if (!dec.isFinite() || dec.lessThan(MIN_POS_QTY_KG) || dec.greaterThan(MAX_POS_QTY_KG)) {
    return null;
  }

  return dec.toFixed(2);
}

export function parsePaidRupiah(value: unknown): string | null {
  const text = normalizeText(value);
  if (!text || !/^\d+$/.test(text)) {
    return null;
  }

  let dec: Decimal;
  try {
    dec = new Decimal(text);
  } catch {
    return null;
  }

  if (!dec.isFinite() || dec.isNegative() || !dec.isInteger() || dec.greaterThan(MAX_RUPIAH)) {
    return null;
  }

  return dec.toFixed(0);
}

export function parseProductIdString(value: unknown): string | null {
  const text = normalizeText(value);
  if (!/^\d+$/.test(text)) return null;
  try {
    const id = BigInt(text);
    return id > BigInt(0) ? id.toString() : null;
  } catch {
    return null;
  }
}

export const posCartItemSchema = z.object({
  productId: z
    .union([z.string(), z.number(), z.bigint()])
    .transform((val) => parseProductIdString(val))
    .refine((val): val is string => val !== null, {
      message: "ID produk tidak valid.",
    }),
  qtyKg: z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .transform((val) => parsePosQtyKg(val))
    .refine((val): val is string => val !== null, {
      message: `Jumlah (kg) minimal ${MIN_POS_QTY_KG.replace(".", ",")} kg, maksimal 2 angka di belakang koma (contoh 0,25 atau 1,5).`,
    }),
});

export const createPosTransactionSchema = z.object({
  requestId: z.uuid({ message: "Kode kiriman tidak valid." }).optional(),
  items: z
    .array(posCartItemSchema, { message: "Daftar barang transaksi wajib diisi." })
    .min(1, "Keranjang kasir belum memiliki barang.")
    .max(100, "Maksimal 100 baris barang per transaksi."),
  paidAmount: z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .transform((val) => parsePaidRupiah(val))
    .refine((val): val is string => val !== null, {
      message: "Uang bayar wajib diisi angka bulat 0 atau lebih, tanpa titik atau koma.",
    }),
});

export type CreatePosTransactionInput = z.infer<typeof createPosTransactionSchema>;
