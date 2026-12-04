import Decimal from "decimal.js";
import { z } from "zod";

function normalizeText(value: unknown): string {
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value.trim();
  return "";
}

export function parseSignedKgDecimal(
  value: unknown,
  options: { allowNegative: boolean },
): string | null {
  const text = normalizeText(value).replace(",", ".");
  if (!text || !/^[+-]?\d+(?:\.\d{1,2})?$/.test(text)) {
    return null;
  }

  let dec: Decimal;
  try {
    dec = new Decimal(text);
  } catch {
    return null;
  }

  if (!dec.isFinite() || dec.isZero()) {
    return null;
  }
  if (!options.allowNegative && dec.isNegative()) {
    return null;
  }
  if (dec.abs().greaterThan("9999999999.99")) {
    return null;
  }

  return dec.toFixed(2);
}

export const DEFAULT_SET_STOCK_REASON = "Penyesuaian stok";

export function parseTargetKgDecimal(value: unknown): string | null {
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

  if (!dec.isFinite() || dec.isNegative() || dec.greaterThan("9999999999.99")) {
    return null;
  }

  return dec.toFixed(2);
}

const reasonField = z
  .string({ message: "Alasan wajib diisi." })
  .trim()
  .min(1, "Alasan wajib diisi.")
  .max(255, "Alasan maksimal 255 karakter.");

export const restockSchema = z.object({
  amountKg: z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .transform((val) => parseSignedKgDecimal(val, { allowNegative: false }))
    .refine((val): val is string => val !== null, {
      message:
        "Jumlah tambah stok (kg) wajib diisi angka lebih dari 0, gunakan koma untuk desimal, tanpa titik ribuan, contoh 10 atau 1,5.",
    }),
  reason: reasonField,
});

export const adjustmentSchema = z.object({
  deltaKg: z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .transform((val) => parseSignedKgDecimal(val, { allowNegative: true }))
    .refine((val): val is string => val !== null, {
      message:
        "Jumlah koreksi stok (kg) wajib diisi angka selain 0 (boleh negatif), gunakan koma untuk desimal, tanpa titik ribuan, contoh -1,5 atau 2,5.",
    }),
  reason: reasonField,
});

export const setStockSchema = z.object({
  targetQtyKg: z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .transform((val) => parseTargetKgDecimal(val))
    .refine((val): val is string => val !== null, {
      message:
        "Stok target (kg) wajib diisi angka 0 atau lebih, gunakan koma untuk desimal, tanpa titik ribuan, contoh 10 atau 1,5.",
    }),
  reason: z
    .union([z.string(), z.null(), z.undefined()])
    .optional()
    .transform((val) => {
      if (typeof val !== "string") return DEFAULT_SET_STOCK_REASON;
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : DEFAULT_SET_STOCK_REASON;
    })
    .refine((val) => val.length <= 255, {
      message: "Alasan maksimal 255 karakter.",
    }),
});

export type RestockInput = z.infer<typeof restockSchema>;
export type AdjustmentInput = z.infer<typeof adjustmentSchema>;
export type SetStockInput = z.infer<typeof setStockSchema>;

export function parsePositiveBigIntId(rawId: string): bigint | null {
  if (!/^\d+$/.test(rawId)) return null;
  try {
    const id = BigInt(rawId);
    return id > BigInt(0) ? id : null;
  } catch {
    return null;
  }
}

export function formatZodFieldErrors(
  issues: { path: PropertyKey[]; message: string }[],
): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join(".") || "_form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}
