import Decimal from "decimal.js";
import { z } from "zod";

function normalizeText(value: unknown): string {
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value.trim();
  return "";
}

function parseWholeRupiah(value: unknown): string | null {
  const text = normalizeText(value);
  if (!text || !/^\d+$/.test(text)) return null;
  const dec = new Decimal(text);
  if (!dec.isFinite() || dec.isNegative() || !dec.isInteger()) return null;
  if (dec.greaterThan("99999999999999")) return null;
  return dec.toFixed(0);
}

export function parseKgDecimal(value: unknown): string | null {
  const text = normalizeText(value).replace(",", ".");
  if (!text || !/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const dec = new Decimal(text);
  if (!dec.isFinite() || dec.isNegative()) return null;
  if (dec.greaterThan("9999999999.99")) return null;
  return dec.toFixed(2);
}

const optionalTrimmedText = (maxLen: number, label: string) =>
  z
    .union([z.string(), z.null(), z.undefined()])
    .optional()
    .transform((val) => {
      if (typeof val !== "string") return null;
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : null;
    })
    .refine((val) => val === null || val.length <= maxLen, {
      message: `${label} maksimal ${maxLen} karakter.`,
    });

const LOCAL_PHOTO_PATH_REGEX = /^\/[A-Za-z0-9._\/-]+\.(jpg|jpeg|png|webp|svg)$/i;

const optionalPhotoUrl = z
  .union([z.string(), z.null(), z.undefined()])
  .optional()
  .transform((val) => {
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine((val) => {
    if (val === null) return true;
    if (val.length > 500) return false;
    if (
      /^https?:\/\//i.test(val) ||
      val.includes("//") ||
      val.includes("\\") ||
      val.includes("..")
    ) {
      return false;
    }
    return LOCAL_PHOTO_PATH_REGEX.test(val);
  }, "Jalur foto harus di folder public dan berakhiran .jpg, .jpeg, .png, .webp, atau .svg (mis. /products/telur-1kg.jpg).");

const rupiahField = (label: string, example: string) =>
  z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .transform((val) => parseWholeRupiah(val))
    .refine((val): val is string => val !== null, {
      message: `${label} wajib diisi angka bulat, tanpa titik atau koma, contoh ${example}.`,
    });

const initialStockField = z
  .union([z.string(), z.number(), z.null(), z.undefined()])
  .transform((val) => parseKgDecimal(val))
  .refine((val): val is string => val !== null, {
    message:
      "Stok awal (kg) wajib diisi angka 0 atau lebih, gunakan koma untuk desimal, tanpa titik ribuan, contoh 1,5.",
  });

const baseProductFields = {
  name: z
    .string({ message: "Nama produk wajib diisi (maksimal 120 karakter)." })
    .trim()
    .min(1, "Nama produk wajib diisi (maksimal 120 karakter).")
    .max(120, "Nama produk maksimal 120 karakter."),
  category: optionalTrimmedText(80, "Kategori"),
  description: optionalTrimmedText(500, "Deskripsi"),
  pricePerKg: rupiahField("Harga jual per kg", "30000"),
  costPerKg: rupiahField("Harga pokok per kg", "24000"),
  photoUrl: optionalPhotoUrl,
};

export const createProductSchema = z.object({
  ...baseProductFields,
  initialStockKg: initialStockField,
});

export const updateProductSchema = z.object({
  ...baseProductFields,
  isActive: z.boolean().optional(),
});

export const quickPriceSchema = z.object({
  pricePerKg: rupiahField("Harga jual per kg", "30000"),
  costPerKg: rupiahField("Harga pokok per kg", "24000"),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type QuickPriceInput = z.infer<typeof quickPriceSchema>;
