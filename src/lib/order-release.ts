import { Prisma } from "@/generated/prisma/client";
import { returnTransactionStock } from "./stock-return";

export const RELEASABLE_ORDER_INCLUDE = {
  transactions: {
    select: {
      id: true,
      transaction_items: {
        select: { product_id: true, qty_kg: true },
        orderBy: { id: "asc" },
      },
      payments: {
        select: { id: true, method: true, status: true, amount: true },
        orderBy: { id: "asc" },
      },
    },
  },
} satisfies Prisma.online_ordersInclude;

type ReleasableOrder = Prisma.online_ordersGetPayload<{
  include: typeof RELEASABLE_ORDER_INCLUDE;
}>;

/**
 * Menutup pesanan (dibatalkan atau kedaluwarsa): stok kembali, transaksi batal,
 * pembayaran ditutup, dan riwayat tercatat. Baris pesanan harus sudah dikunci.
 */
export async function releaseOnlineOrder(
  tx: Prisma.TransactionClient,
  params: {
    order: ReleasableOrder;
    nextStatus: "cancelled" | "expired";
    reason: string;
    actorUserId: string | null;
    actorType: "admin" | "customer" | "system";
  },
): Promise<void> {
  const { order, reason, actorUserId } = params;
  const now = new Date();

  await returnTransactionStock(tx, {
    items: order.transactions.transaction_items,
    movementType: "release",
    refType: "online_order_cancel",
    transactionId: order.transaction_id,
    reason,
    actorUserId,
  });

  await tx.online_orders.update({
    where: { id: order.id },
    data: { status: params.nextStatus, cancel_reason: reason },
  });

  await tx.transactions.update({
    where: { id: order.transaction_id },
    data: {
      status: "void",
      sold_at: null,
      void_reason: reason,
      voided_by: actorUserId,
      voided_at: now,
    },
  });

  const payment = order.transactions.payments[0];
  if (payment?.status === "pending") {
    await tx.payments.update({
      where: { id: payment.id },
      data: { status: "failed" },
    });
  } else if (payment?.status === "paid") {
    await tx.payments.update({
      where: { id: payment.id },
      data: {
        status: "refunded",
        refunded_amount: payment.amount,
        refunded_at: now,
        refund_note: reason,
      },
    });
  }

  await tx.order_status_history.create({
    data: {
      order_id: order.id,
      from_status: order.status,
      to_status: params.nextStatus,
      actor_id: actorUserId,
      actor_type: params.actorType,
      note: reason,
    },
  });
}
