import { z } from "zod";
import { parseAndNormalizeIndonesianPhone } from "./order";
import { parseKgDecimal } from "./product";

export const ADMIN_ORDER_PAGE_SIZE = 50;
const MAX_ORDER_LIMIT = 1000;

export function parseOrderLimit(raw: string | null): number {
  const limit = Number(raw);
  if (!Number.isInteger(limit) || limit < 1) return ADMIN_ORDER_PAGE_SIZE;
  return Math.min(limit, MAX_ORDER_LIMIT);
}

export const ADMIN_ORDER_ACTIONS = [
  "mark_paid",
  "process",
  "ready",
  "complete",
  "cancel",
  "fail_delivery",
  "confirm_refund",
] as const;

export type AdminOrderAction = (typeof ADMIN_ORDER_ACTIONS)[number];

export const ADMIN_ORDER_STATUS_FILTERS = [
  "all",
  "pending_payment",
  "paid",
  "processing",
  "ready",
  "completed",
  "cancelled",
  "expired",
  "refund_due",
] as const;

export type AdminOrderStatusFilter = (typeof ADMIN_ORDER_STATUS_FILTERS)[number];

export const adminOrderActionSchema = z
  .object({
    action: z.enum(ADMIN_ORDER_ACTIONS, {
      message: "Aksi pesanan tidak dikenali.",
    }),
    reason: z
      .union([z.string(), z.null(), z.undefined()])
      .optional()
      .transform((val) => {
        if (typeof val !== "string") return null;
        const trimmed = val.trim();
        return trimmed.length > 0 ? trimmed : null;
      }),
  })
  .superRefine((data, ctx) => {
    if (data.action === "cancel" || data.action === "fail_delivery") {
      const label =
        data.action === "cancel" ? "Alasan pembatalan" : "Alasan gagal dikirim";
      if (!data.reason || data.reason.length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["reason"],
          message: `${label} wajib diisi (minimal 3 karakter).`,
        });
      } else if (data.reason.length > 300) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["reason"],
          message: `${label} maksimal 300 karakter.`,
        });
      }
    }
  });

export type AdminOrderActionInput = z.infer<typeof adminOrderActionSchema>;

const optionalShortText = (maxLen: number, label: string) =>
  z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => (typeof val === "string" ? val.trim() : ""))
    .refine((val) => val.length <= maxLen, {
      message: `${label} maksimal ${maxLen} karakter.`,
    });

export const adminSettingsSchema = z
  .object({
    storeName: z
      .string({ message: "Nama toko wajib diisi." })
      .trim()
      .min(1, "Nama toko wajib diisi.")
      .max(120, "Nama toko maksimal 120 karakter."),
    storeAddress: optionalShortText(500, "Alamat toko"),
    storePhone: optionalShortText(50, "Telepon toko"),
    openingHours: optionalShortText(200, "Jam buka"),
    payDeadlineHours: z.coerce
      .number({ message: "Batas waktu wajib diisi angka." })
      .int("Batas waktu wajib berupa jam bulat.")
      .min(1, "Batas waktu minimal 1 jam.")
      .max(720, "Batas waktu maksimal 720 jam (30 hari)."),
    bankName: optionalShortText(80, "Nama bank"),
    bankAccountNo: optionalShortText(80, "Nomor rekening"),
    bankAccountName: optionalShortText(120, "Nama pemilik rekening"),
    codEnabled: z.boolean({ message: "Status COD tidak valid." }),
    bankTransferEnabled: z.boolean({ message: "Status Transfer Bank tidak valid." }),
    lowStockThresholdKg: z
      .union([z.string(), z.number(), z.null(), z.undefined()])
      .transform((val) => parseKgDecimal(val))
      .refine((val): val is string => val !== null, {
        message:
          "Ambang stok sedikit wajib diisi angka 0 atau lebih (contoh: 5 atau 2,5).",
      }),
    // Kosong berarti notifikasi dimatikan
    orderNotificationPhone: optionalShortText(30, "Nomor WhatsApp")
      .transform((val) => (val ? parseAndNormalizeIndonesianPhone(val) : ""))
      .refine((val): val is string => val !== null, {
        message: "Nomor WhatsApp tidak valid (contoh: 08123456789).",
      }),
  })
  .superRefine((data, ctx) => {
    if (!data.codEnabled && !data.bankTransferEnabled) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["paymentMethods"],
        message: "Minimal satu metode pembayaran harus aktif.",
      });
    }
    if (data.bankTransferEnabled) {
      const requiredBankFields = [
        ["bankName", "Nama bank"],
        ["bankAccountNo", "Nomor rekening"],
        ["bankAccountName", "Nama pemilik rekening"],
      ] as const;
      for (const [field, label] of requiredBankFields) {
        if (!data[field]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [field],
            message: `${label} wajib diisi jika Transfer Bank aktif.`,
          });
        }
      }
    }
  });

export type AdminSettingsInput = z.infer<typeof adminSettingsSchema>;
