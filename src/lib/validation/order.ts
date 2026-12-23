import Decimal from "decimal.js";
import { z } from "zod";
import {
  MAX_ONLINE_CART_ITEMS,
  MAX_ONLINE_LINE_QTY_KG,
  MAX_ONLINE_ORDER_QTY_KG,
  MIN_ONLINE_QTY_KG,
  ONLINE_QTY_STEP_KG,
  parseOnlineQtyKg,
} from "../online-cart";
import { parseProductIdString } from "./pos";

export {
  MAX_ONLINE_CART_ITEMS,
  MAX_ONLINE_LINE_QTY_KG,
  MAX_ONLINE_ORDER_QTY_KG,
  MIN_ONLINE_QTY_KG,
  ONLINE_QTY_STEP_KG,
  parseOnlineQtyKg,
};

const MAX_LINE_QTY_DEC = new Decimal(MAX_ONLINE_LINE_QTY_KG);
const MAX_ORDER_QTY_DEC = new Decimal(MAX_ONLINE_ORDER_QTY_KG);

export function parseAndNormalizeIndonesianPhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/[\s-]+/g, "");
  if (!/^(?:\+62|62|08)\d+$/.test(cleaned)) {
    return null;
  }

  // Normalisasi dulu ke format 62xxxxxxxxxx
  let normalized: string;
  if (cleaned.startsWith("+62")) {
    normalized = cleaned.slice(1);
  } else if (cleaned.startsWith("08")) {
    normalized = `62${cleaned.slice(1)}`;
  } else {
    normalized = cleaned;
  }

  const subscriberDigits = normalized.slice(2);
  if (
    subscriberDigits.startsWith("0") ||
    subscriberDigits.length < 9 ||
    subscriberDigits.length > 12
  ) {
    return null;
  }

  return normalized;
}

function countLetters(value: string): number {
  return (value.match(/\p{L}/gu) ?? []).length;
}

const minLabel = MIN_ONLINE_QTY_KG.replace(".", ",");
const stepLabel = ONLINE_QTY_STEP_KG.replace(".", ",");
const maxLineLabel = new Decimal(MAX_ONLINE_LINE_QTY_KG).toFixed(0);
const maxOrderLabel = new Decimal(MAX_ONLINE_ORDER_QTY_KG).toFixed(0);

export const onlineOrderItemSchema = z.object({
  productId: z
    .union([z.string(), z.number(), z.bigint()])
    .transform((val) => parseProductIdString(val))
    .refine((val): val is string => val !== null, {
      message: "Produk yang dipilih tidak valid.",
    }),
  qtyKg: z
    .union([z.string(), z.number(), z.null(), z.undefined()])
    .transform((val) => parseOnlineQtyKg(val))
    .refine((val): val is string => val !== null, {
      message: `Jumlah (kg) minimal ${minLabel} kg, kelipatan ${stepLabel} kg, dan maksimal ${maxLineLabel} kg per barang.`,
      // Tanpa ini, penjumlahan berat di bawah memproses nilai kosong dan galat
      abort: true,
    }),
  seenPricePerKg: z
    .string()
    .regex(/^\d{1,14}$/, "Harga produk tidak valid.")
    .optional(),
});

export const createOrderSchema = z
  .object({
    items: z
      .array(onlineOrderItemSchema, { message: "Daftar belanja wajib diisi." })
      .min(1, "Keranjang belanja masih kosong.")
      .max(MAX_ONLINE_CART_ITEMS, `Maksimal ${MAX_ONLINE_CART_ITEMS} baris barang per pesanan.`),
    customerName: z
      .string({ message: "Nama lengkap wajib diisi." })
      .trim()
      .max(100, "Nama maksimal 100 karakter.")
      .refine((val) => countLetters(val) >= 2, {
        message: "Nama minimal berisi 2 huruf.",
      }),
    customerPhone: z
      .union([z.string(), z.null(), z.undefined()])
      .transform((val) => parseAndNormalizeIndonesianPhone(val))
      .refine((val): val is string => val !== null, {
        message:
          "Nomor telepon wajib diawali 08, 62, atau +62 dengan 9 sampai 12 digit setelah kode negara (contoh: 08123456789).",
      }),
    shipAddress: z
      .string({ message: "Alamat pengantaran wajib diisi." })
      .trim()
      .min(10, "Alamat pengantaran minimal 10 karakter.")
      .max(500, "Alamat pengantaran maksimal 500 karakter."),
    customerNote: z
      .union([z.string(), z.null(), z.undefined()])
      .optional()
      .transform((val) => {
        if (typeof val !== "string") return null;
        const trimmed = val.trim();
        return trimmed.length > 0 ? trimmed : null;
      })
      .refine((val) => val === null || val.length <= 255, {
        message: "Catatan maksimal 255 karakter.",
      }),
    paymentMethod: z.enum(["cod", "bank_transfer"], {
      message: "Pilih metode pembayaran COD atau Transfer Bank.",
    }),
    website: z
      .union([z.string(), z.null(), z.undefined()])
      .optional()
      .transform((val) => (typeof val === "string" ? val.trim() : "")),
  })
  .superRefine((data, ctx) => {
    const qtyByProduct = new Map<string, Decimal>();
    let totalOrderQty = new Decimal("0.00");

    for (const item of data.items) {
      const qty = new Decimal(item.qtyKg);
      totalOrderQty = totalOrderQty.plus(qty);
      const nextProdQty = (qtyByProduct.get(item.productId) ?? new Decimal("0.00")).plus(qty);
      qtyByProduct.set(item.productId, nextProdQty);

      if (nextProdQty.greaterThan(MAX_LINE_QTY_DEC)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["items"],
          message: `Jumlah per produk maksimal ${maxLineLabel} kg dalam satu pesanan.`,
        });
        return;
      }
    }

    if (totalOrderQty.greaterThan(MAX_ORDER_QTY_DEC)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["items"],
        message: `Total berat dalam satu pesanan maksimal ${maxOrderLabel} kg.`,
      });
    }
  });

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
