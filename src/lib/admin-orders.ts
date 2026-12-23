import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";
import { RELEASABLE_ORDER_INCLUDE, releaseOnlineOrder } from "./order-release";
import {
  ADMIN_ORDER_PAGE_SIZE,
  type AdminOrderAction,
  type AdminOrderStatusFilter,
} from "./validation/admin-order";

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

export async function getLatestOnlineOrderId(
  db: typeof prisma = prisma,
): Promise<string> {
  const latest = await db.online_orders.findFirst({
    orderBy: { id: "desc" },
    select: { id: true },
  });
  return (latest?.id ?? BigInt(0)).toString();
}

/** Pesanan batal yang sudah dibayar, tetapi dananya belum dikembalikan. */
const REFUND_DUE_WHERE = {
  status: "cancelled",
  transactions: { payments: { some: { status: "paid" } } },
} satisfies Prisma.online_ordersWhereInput;

export async function countRefundDueOrders(
  db: typeof prisma = prisma,
): Promise<number> {
  return db.online_orders.count({ where: REFUND_DUE_WHERE });
}

export async function listAdminOnlineOrders(
  filters?: { status?: AdminOrderStatusFilter; q?: string; limit?: number },
  db: typeof prisma = prisma,
): Promise<AdminOrderDetailDto[]> {
  const statusFilter = filters?.status ?? "all";
  const where: Prisma.online_ordersWhereInput = {};
  if (statusFilter === "refund_due") {
    Object.assign(where, REFUND_DUE_WHERE);
  } else if (statusFilter !== "all") {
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
    take: filters?.limit ?? ADMIN_ORDER_PAGE_SIZE,
  });

  return rows.map(toAdminOrderDetailDto);
}

/** Mengambil satu baris lebih untuk mengetahui apakah masih ada pesanan lain. */
export async function listAdminOrderPage(filters: {
  status?: AdminOrderStatusFilter;
  q?: string;
  limit: number;
}): Promise<{ orders: AdminOrderDetailDto[]; hasMore: boolean }> {
  const rows = await listAdminOnlineOrders({ ...filters, limit: filters.limit + 1 });
  return { orders: rows.slice(0, filters.limit), hasMore: rows.length > filters.limit };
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
            "Pesanan COD hanya dapat diproses dari status Menunggu Diproses.",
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
          message:
            "Pesanan yang sudah Siap/Dikirim tidak dapat dibatalkan. Gunakan Gagal dikirim jika pembeli tidak menerima barang.",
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

    case "fail_delivery": {
      if (currentStatus !== "ready") {
        return {
          ok: false,
          message: "Gagal dikirim hanya untuk pesanan berstatus Siap/Dikirim.",
        };
      }
      return { ok: true, nextStatus: "cancelled" };
    }

    case "confirm_refund": {
      if (currentStatus !== "cancelled") {
        return {
          ok: false,
          message: "Pengembalian dana hanya untuk pesanan yang dibatalkan.",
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

  const releasesOrder =
    params.action === "cancel" || params.action === "fail_delivery";

  if (releasesOrder && (!trimmedReason || trimmedReason.length < 3)) {
    return {
      kind: "invalid_transition",
      message:
        params.action === "cancel"
          ? "Alasan pembatalan wajib diisi (minimal 3 karakter)."
          : "Alasan gagal dikirim wajib diisi (minimal 3 karakter).",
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
        include: RELEASABLE_ORDER_INCLUDE,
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

      if (params.action === "confirm_refund" && primaryPayment?.status !== "paid") {
        return {
          kind: "invalid_transition",
          message: "Tidak ada dana yang perlu dikembalikan untuk pesanan ini.",
        };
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
      }

      if (params.action === "confirm_refund" && primaryPayment) {
        await tx.payments.update({
          where: { id: primaryPayment.id },
          data: {
            status: "refunded",
            refunded_amount: primaryPayment.amount,
            refunded_at: now,
          },
        });
      }

      if (releasesOrder) {
        await releaseOnlineOrder(tx, {
          order,
          nextStatus: "cancelled",
          reason:
            params.action === "fail_delivery"
              ? `Gagal dikirim: ${trimmedReason}`
              : (trimmedReason ?? ""),
          actorUserId: params.actorUserId,
          actorType: "admin",
        });
      } else {
        await tx.order_status_history.create({
          data: {
            order_id: order.id,
            from_status: previousStatus,
            to_status: nextStatus,
            actor_id: params.actorUserId,
            actor_type: "admin",
            note:
              params.action === "confirm_refund" ? "Dana sudah dikembalikan" : null,
          },
        });
      }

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
