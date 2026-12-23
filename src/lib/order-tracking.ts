import Decimal from "decimal.js";
import { z } from "zod";
import { prisma } from "./db";
import type { BankAccountInfo } from "./online-cart";
import { RELEASABLE_ORDER_INCLUDE, releaseOnlineOrder } from "./order-release";
import { parseBankAccountSetting } from "./orders";
import { parseAndNormalizeIndonesianPhone } from "./validation/order";

// Pesan sama untuk nomor pesanan maupun telepon yang salah agar tidak bisa ditebak
export const TRACKING_NOT_FOUND_MESSAGE =
  "Pesanan tidak ditemukan. Periksa kembali nomor pesanan dan nomor telepon Anda.";

export const trackOrderSchema = z.object({
  orderNo: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^TLR-\d{8}-\d{4,9}$/),
  phone: z
    .string()
    .transform(parseAndNormalizeIndonesianPhone)
    .refine((value): value is string => value !== null),
});

export type TrackOrderInput = z.infer<typeof trackOrderSchema>;

/** Pembeli boleh membatalkan selama pesanan belum diproses (SRS FR-PSN-05). */
function isCancellableByCustomer(status: string): boolean {
  return status === "pending_payment" || status === "paid";
}

export type TrackedOrderDto = {
  orderNo: string;
  status: string;
  paymentMethod: string;
  total: string;
  payBefore: string;
  createdAt: string;
  cancelReason: string | null;
  canCancel: boolean;
  /** Terisi bila pesanan yang sudah dibayar dibatalkan. */
  refund: "due" | "done" | null;
  items: Array<{ id: string; productName: string; qtyKg: string; lineTotal: string }>;
  history: Array<{ id: string; status: string; createdAt: string }>;
  /** Hanya untuk transfer yang belum dibayar. */
  bankAccount: BankAccountInfo | null;
};

export async function trackOnlineOrder(
  input: TrackOrderInput,
): Promise<TrackedOrderDto | null> {
  const row = await prisma.online_orders.findFirst({
    where: { order_no: input.orderNo, customer_phone: input.phone },
    select: {
      order_no: true,
      status: true,
      pay_before: true,
      created_at: true,
      cancel_reason: true,
      transactions: {
        select: {
          total: true,
          payments: { select: { method: true, status: true }, orderBy: { id: "asc" }, take: 1 },
          transaction_items: {
            select: { id: true, product_name: true, qty_kg: true, line_total: true },
            orderBy: { id: "asc" },
          },
        },
      },
      order_status_history: {
        select: { id: true, to_status: true, created_at: true },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
      },
    },
  });
  if (!row) return null;

  const payment = row.transactions.payments[0];
  const paymentMethod = payment?.method ?? "cod";
  const awaitingPayment = row.status === "pending_payment";
  const bankAccount =
    awaitingPayment && paymentMethod === "bank_transfer"
      ? parseBankAccountSetting(
          await prisma.store_settings.findMany({
            where: { key: "bank_account" },
            select: { key: true, value: true },
          }),
        )
      : null;

  return {
    orderNo: row.order_no,
    status: row.status,
    paymentMethod,
    total: new Decimal(row.transactions.total.toString()).toFixed(0),
    payBefore: row.pay_before.toISOString(),
    createdAt: row.created_at.toISOString(),
    cancelReason: row.cancel_reason,
    canCancel: isCancellableByCustomer(row.status),
    refund:
      payment?.status === "refunded"
        ? "done"
        : row.status === "cancelled" && payment?.status === "paid"
          ? "due"
          : null,
    items: row.transactions.transaction_items.map((item) => ({
      id: item.id.toString(),
      productName: item.product_name,
      qtyKg: new Decimal(item.qty_kg.toString()).toFixed(2),
      lineTotal: new Decimal(item.line_total.toString()).toFixed(2),
    })),
    history: row.order_status_history.map((entry) => ({
      id: entry.id.toString(),
      status: entry.to_status,
      createdAt: entry.created_at.toISOString(),
    })),
    bankAccount,
  };
}

export type CancelByCustomerResult =
  | { kind: "ok" }
  | { kind: "not_found"; message: string }
  | { kind: "not_allowed"; message: string };

export async function cancelOrderByCustomer(
  input: TrackOrderInput,
): Promise<CancelByCustomerResult> {
  return prisma.$transaction(
    async (tx) => {
      const locked = await tx.$queryRaw<{ id: bigint }[]>`
        SELECT id FROM online_orders
        WHERE order_no = ${input.orderNo} AND customer_phone = ${input.phone}
        FOR UPDATE
      `;
      if (locked.length === 0) {
        return { kind: "not_found", message: TRACKING_NOT_FOUND_MESSAGE };
      }

      const order = await tx.online_orders.findUniqueOrThrow({
        where: { id: locked[0].id },
        include: RELEASABLE_ORDER_INCLUDE,
      });
      if (!isCancellableByCustomer(order.status)) {
        return {
          kind: "not_allowed",
          message:
            "Pesanan ini sudah tidak bisa dibatalkan sendiri. Silakan hubungi toko.",
        };
      }

      await releaseOnlineOrder(tx, {
        order,
        nextStatus: "cancelled",
        reason: "Dibatalkan oleh pembeli",
        actorUserId: null,
        actorType: "customer",
      });
      return { kind: "ok" };
    },
    { maxWait: 10000, timeout: 15000 },
  );
}
