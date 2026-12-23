import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";
import {
  type AdminOrderAction,
  type AdminOrderStatusFilter,
} from "./validation/admin-order";

const ZERO_KG = new Decimal("0.00");

export type AdminOrderItemDto = {
  id: string;
  productId: string;
  productName: string;
  qtyKg: string;
  unitPrice: string;
  lineTotal: string;
};

export type AdminOrderHistoryDto = {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  actorType: string;
  actorName: string | null;
  note: string | null;
  createdAt: string;
};

export type AdminOrderDetailDto = {
  id: string;
  transactionId: string;
  orderNo: string;
  status: string;
  fulfillment: string;
  customerName: string;
  customerPhone: string;
  shipAddress: string;
  customerNote: string | null;
  cancelReason: string | null;
  payBefore: string;
  createdAt: string;
  updatedAt: string;
  transactionStatus: string;
  soldAt: string | null;
  subtotal: string;
  shippingFee: string;
  total: string;
  paymentMethod: string;
  paymentStatus: string;
  paidAt: string | null;
  confirmedByName: string | null;
  items: AdminOrderItemDto[];
  history: AdminOrderHistoryDto[];
};

const ORDER_DETAIL_INCLUDE = {
  transactions: {
    select: {
      id: true,
      status: true,
      sold_at: true,
      subtotal: true,
      shipping_fee: true,
      total: true,
      transaction_items: {
        select: {
          id: true,
          product_id: true,
          product_name: true,
          qty_kg: true,
          unit_price: true,
          line_total: true,
        },
        orderBy: { id: "asc" },
      },
      payments: {
        select: {
          id: true,
          method: true,
          status: true,
          paid_at: true,
          users: { select: { name: true, username: true } },
        },
        orderBy: { id: "asc" },
      },
    },
  },
  order_status_history: {
    select: {
      id: true,
      from_status: true,
      to_status: true,
      actor_type: true,
      note: true,
      created_at: true,
      users: { select: { name: true, username: true } },
    },
    orderBy: [{ created_at: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.online_ordersInclude;

type OrderDetailRow = Prisma.online_ordersGetPayload<{
  include: typeof ORDER_DETAIL_INCLUDE;
}>;

function toAdminOrderDetailDto(row: OrderDetailRow): AdminOrderDetailDto {
  const payment = row.transactions.payments[0] ?? null;

  return {
    id: row.id.toString(),
    transactionId: row.transaction_id.toString(),
    orderNo: row.order_no,
    status: row.status,
    fulfillment: row.fulfillment,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    shipAddress: row.ship_address ?? "",
    customerNote: row.note,
    cancelReason: row.cancel_reason,
    payBefore: row.pay_before.toISOString(),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    transactionStatus: row.transactions.status,
    soldAt: row.transactions.sold_at ? row.transactions.sold_at.toISOString() : null,
    subtotal: new Decimal(row.transactions.subtotal.toString()).toFixed(0),
    shippingFee: new Decimal(row.transactions.shipping_fee.toString()).toFixed(0),
    total: new Decimal(row.transactions.total.toString()).toFixed(0),
    paymentMethod: payment?.method ?? "cod",
    paymentStatus: payment?.status ?? "pending",
    paidAt: payment?.paid_at ? payment.paid_at.toISOString() : null,
    confirmedByName: payment?.users
      ? payment.users.name || payment.users.username
      : null,
    items: row.transactions.transaction_items.map((item) => ({
      id: item.id.toString(),
      productId: item.product_id.toString(),
      productName: item.product_name,
      qtyKg: new Decimal(item.qty_kg.toString()).toFixed(2),
      unitPrice: new Decimal(item.unit_price.toString()).toFixed(0),
      lineTotal: new Decimal(item.line_total.toString()).toFixed(2),
    })),
    history: row.order_status_history.map((h) => ({
      id: h.id.toString(),
      fromStatus: h.from_status,
      toStatus: h.to_status,
      actorType: h.actor_type,
      actorName: h.users ? h.users.name || h.users.username : null,
      note: h.note,
      createdAt: h.created_at.toISOString(),
    })),
  };
}

export async function countNewOnlineOrders(
  db: typeof prisma = prisma,
): Promise<number> {
  return db.online_orders.count({
    where: { status: "pending_payment" },
  });
}

export async function listAdminOnlineOrders(
  filters?: { status?: AdminOrderStatusFilter; q?: string },
  db: typeof prisma = prisma,
): Promise<AdminOrderDetailDto[]> {
  const statusFilter = filters?.status ?? "all";
  const where: Prisma.online_ordersWhereInput = {};
  if (statusFilter !== "all") {
    where.status = statusFilter;
  }

  const q = filters?.q?.trim();
  if (q) {
    // Prisma tidak meng-escape wildcard LIKE, jadi % dan _ dicari apa adanya
    const contains = q.replace(/[\\%_]/g, "\\$&");
    where.OR = [
      { order_no: { contains, mode: "insensitive" } },
      { customer_name: { contains, mode: "insensitive" } },
    ];
  }

  const rows = await db.online_orders.findMany({
    where,
    include: ORDER_DETAIL_INCLUDE,
    orderBy: [{ created_at: "desc" }, { id: "desc" }],
    take: 200,
  });

  return rows.map(toAdminOrderDetailDto);
}

export async function getAdminOnlineOrderById(
  orderId: bigint,
  db: typeof prisma = prisma,
): Promise<AdminOrderDetailDto | null> {
  const row = await db.online_orders.findUnique({
    where: { id: orderId },
    include: ORDER_DETAIL_INCLUDE,
  });
  return row ? toAdminOrderDetailDto(row) : null;
}

export type OrderTransitionResolution =
  | { ok: true; nextStatus: string }
  | { ok: false; message: string };

export function resolveAdminOrderTransition(
  currentStatus: string,
  paymentMethod: string,
  action: AdminOrderAction,
): OrderTransitionResolution {
  switch (action) {
    case "mark_paid": {
      if (paymentMethod !== "bank_transfer") {
        return {
          ok: false,
          message:
            "Aksi Tandai dibayar hanya untuk pesanan transfer bank. Pembayaran COD dikonfirmasi saat pesanan selesai.",
        };
      }
      if (currentStatus !== "pending_payment") {
        return {
          ok: false,
          message:
            "Hanya pesanan berstatus Menunggu Pembayaran yang dapat ditandai dibayar.",
        };
      }
      return { ok: true, nextStatus: "paid" };
    }

    case "process": {
      if (paymentMethod === "bank_transfer") {
        if (currentStatus !== "paid") {
          return {
            ok: false,
            message:
              "Pesanan transfer harus ditandai dibayar terlebih dahulu sebelum diproses.",
          };
        }
        return { ok: true, nextStatus: "processing" };
      }

      if (currentStatus !== "pending_payment") {
        return {
          ok: false,
          message:
            "Pesanan COD hanya dapat diproses dari status Menunggu Pembayaran.",
        };
      }
      return { ok: true, nextStatus: "processing" };
    }

    case "ready": {
      if (currentStatus !== "processing") {
        return {
          ok: false,
          message:
            "Pesanan harus berstatus Diproses sebelum ditandai Siap/Dikirim.",
        };
      }
      return { ok: true, nextStatus: "ready" };
    }

    case "complete": {
      if (currentStatus !== "ready") {
        return {
          ok: false,
          message:
            "Pesanan harus berstatus Siap/Dikirim sebelum ditandai Selesai.",
        };
      }
      return { ok: true, nextStatus: "completed" };
    }

    case "cancel": {
      if (currentStatus === "ready") {
        return {
          ok: false,
          message: "Pesanan yang sudah Siap/Dikirim tidak dapat dibatalkan.",
        };
      }
      if (
        currentStatus !== "pending_payment" &&
        currentStatus !== "paid" &&
        currentStatus !== "processing"
      ) {
        return {
          ok: false,
          message:
            "Pesanan yang sudah selesai, dibatalkan, atau kedaluwarsa tidak dapat dibatalkan.",
        };
      }
      return { ok: true, nextStatus: "cancelled" };
    }
  }
}

export type ApplyAdminOrderActionResult =
  | { kind: "not_found"; message: string }
  | { kind: "invalid_transition"; message: string }
  | { kind: "ok"; order: AdminOrderDetailDto };

export async function applyAdminOrderAction(params: {
  orderId: bigint;
  action: AdminOrderAction;
  reason?: string | null;
  actorUserId: string | null;
}): Promise<ApplyAdminOrderActionResult> {
  const trimmedReason = params.reason?.trim() || null;

  if (params.action === "cancel" && (!trimmedReason || trimmedReason.length < 3)) {
    return {
      kind: "invalid_transition",
      message: "Alasan pembatalan wajib diisi (minimal 3 karakter).",
    };
  }

  return prisma.$transaction(
    async (tx) => {
      // Kunci baris pesanan agar perubahan status serentak ter-serialisasi
      const lockedOrder = await tx.$queryRaw<{ id: bigint }[]>`
        SELECT id FROM online_orders WHERE id = ${params.orderId} FOR UPDATE
      `;
      if (lockedOrder.length === 0) {
        return { kind: "not_found", message: "Pesanan tidak ditemukan." };
      }

      const order = await tx.online_orders.findUniqueOrThrow({
        where: { id: params.orderId },
        include: {
          transactions: {
            select: {
              id: true,
              status: true,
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
        },
      });

      const primaryPayment = order.transactions.payments[0] ?? null;
      const paymentMethod = primaryPayment?.method ?? "cod";
      const transition = resolveAdminOrderTransition(
        order.status,
        paymentMethod,
        params.action,
      );

      if (!transition.ok) {
        return { kind: "invalid_transition", message: transition.message };
      }

      const now = new Date();
      const previousStatus = order.status;
      const nextStatus = transition.nextStatus;

      if (params.action === "mark_paid") {
        await tx.online_orders.update({
          where: { id: order.id },
          data: { status: nextStatus },
        });
        if (primaryPayment) {
          await tx.payments.update({
            where: { id: primaryPayment.id },
            data: {
              status: "paid",
              confirmed_by: params.actorUserId,
              paid_at: now,
            },
          });
        }
      } else if (params.action === "process" || params.action === "ready") {
        await tx.online_orders.update({
          where: { id: order.id },
          data: { status: nextStatus },
        });
      } else if (params.action === "complete") {
        await tx.online_orders.update({
          where: { id: order.id },
          data: { status: nextStatus },
        });
        await tx.transactions.update({
          where: { id: order.transaction_id },
          data: {
            status: "completed",
            sold_at: now,
          },
        });
        if (
          primaryPayment &&
          primaryPayment.method === "cod" &&
          primaryPayment.status !== "paid"
        ) {
          await tx.payments.update({
            where: { id: primaryPayment.id },
            data: {
              status: "paid",
              confirmed_by: params.actorUserId,
              paid_at: now,
            },
          });
        }
      } else if (params.action === "cancel") {
        const qtyByProductId = new Map<string, Decimal>();
        for (const item of order.transactions.transaction_items) {
          const key = item.product_id.toString();
          const current = qtyByProductId.get(key) ?? ZERO_KG;
          qtyByProductId.set(key, current.plus(item.qty_kg.toString()));
        }

        const uniqueProductIds = Array.from(qtyByProductId.keys())
          .map((id) => BigInt(id))
          .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

        if (uniqueProductIds.length > 0) {
          await tx.$queryRaw<{ product_id: bigint }[]>`
            SELECT product_id FROM stocks
            WHERE product_id IN (${Prisma.join(uniqueProductIds)})
            ORDER BY product_id ASC
            FOR UPDATE
          `;

          for (const pid of uniqueProductIds) {
            const restoreQtyStr = qtyByProductId.get(pid.toString())!.toFixed(2);
            const updatedRows = await tx.$queryRaw<{ qty_after_kg: string }[]>`
              UPDATE stocks
              SET qty_kg = qty_kg + CAST(${restoreQtyStr} AS NUMERIC(12,2))
              WHERE product_id = ${pid}
              RETURNING qty_kg::text AS qty_after_kg
            `;
            const qtyAfterStr =
              updatedRows.length > 0
                ? new Decimal(updatedRows[0].qty_after_kg).toFixed(2)
                : restoreQtyStr;

            await tx.stock_movements.create({
              data: {
                product_id: pid,
                type: "release",
                delta_kg: new Prisma.Decimal(restoreQtyStr),
                qty_after_kg: new Prisma.Decimal(qtyAfterStr),
                ref_type: "online_order_cancel",
                ref_id: order.transaction_id,
                reason: trimmedReason,
                actor_id: params.actorUserId,
              },
            });
          }
        }

        await tx.online_orders.update({
          where: { id: order.id },
          data: {
            status: nextStatus,
            cancel_reason: trimmedReason,
          },
        });

        await tx.transactions.update({
          where: { id: order.transaction_id },
          data: {
            status: "void",
            sold_at: null,
            void_reason: trimmedReason,
            voided_by: params.actorUserId,
            voided_at: now,
          },
        });

        if (primaryPayment) {
          if (primaryPayment.status === "pending") {
            await tx.payments.update({
              where: { id: primaryPayment.id },
              data: { status: "failed" },
            });
          } else if (primaryPayment.status === "paid") {
            await tx.payments.update({
              where: { id: primaryPayment.id },
              data: {
                status: "refunded",
                refunded_amount: primaryPayment.amount,
                refunded_at: now,
                refund_note: trimmedReason,
              },
            });
          }
        }
      }

      await tx.order_status_history.create({
        data: {
          order_id: order.id,
          from_status: previousStatus,
          to_status: nextStatus,
          actor_id: params.actorUserId,
          actor_type: "admin",
          note: params.action === "cancel" ? trimmedReason : null,
        },
      });

      const refreshed = await tx.online_orders.findUniqueOrThrow({
        where: { id: order.id },
        include: ORDER_DETAIL_INCLUDE,
      });

      return {
        kind: "ok",
        order: toAdminOrderDetailDto(refreshed),
      };
    },
    { maxWait: 10000, timeout: 15000 },
  );
}
