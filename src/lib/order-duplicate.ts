import Decimal from "decimal.js";
import type { Prisma } from "@/generated/prisma/client";
import type { BankAccountInfo, OnlineOrderReceiptDto } from "./online-cart";
import type { PaymentMethod } from "./payment-methods";

const DUPLICATE_WINDOW_MS = 60_000;

type OrderRequest = {
  items: { productId: bigint; qtyKg: string }[];
  customerName: string;
  customerPhone: string;
  shipAddress: string;
  customerNote: string | null;
  paymentMethod: PaymentMethod;
};

function itemsKey(items: { productId: bigint; qtyKg: string }[]): string {
  return items
    .map((item) => `${item.productId}:${new Decimal(item.qtyKg).toFixed(2)}`)
    .sort()
    .join("|");
}

/**
 * Permintaan yang sama persis dalam satu menit dianggap kiriman ulang, misalnya
 * karena koneksi putus sebelum jawaban diterima. Panggil setelah nomor telepon
 * dikunci agar dua kiriman serentak tidak sama-sama lolos.
 */
export async function findDuplicateOrder(
  tx: Prisma.TransactionClient,
  request: OrderRequest,
  bankAccount: BankAccountInfo,
): Promise<OnlineOrderReceiptDto | null> {
  const recentOrders = await tx.online_orders.findMany({
    where: {
      customer_phone: request.customerPhone,
      customer_name: request.customerName,
      ship_address: request.shipAddress,
      note: request.customerNote,
      status: "pending_payment",
      created_at: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
      transactions: { payments: { some: { method: request.paymentMethod } } },
    },
    include: {
      transactions: {
        include: { transaction_items: { orderBy: { id: "asc" } } },
      },
    },
    orderBy: { id: "desc" },
  });

  const requestedItems = itemsKey(request.items);
  for (const order of recentOrders) {
    const trx = order.transactions;
    const items = trx.transaction_items.map((item) => ({
      productId: item.product_id,
      productName: item.product_name,
      qtyKg: new Decimal(item.qty_kg.toString()).toFixed(2),
      unitPrice: new Decimal(item.unit_price.toString()).toFixed(0),
      lineTotal: new Decimal(item.line_total.toString()).toFixed(2),
    }));
    if (itemsKey(items) !== requestedItems) continue;

    return {
      id: order.id.toString(),
      orderNo: order.order_no,
      status: order.status,
      paymentMethod: request.paymentMethod,
      customerName: order.customer_name,
      customerPhone: request.customerPhone,
      shipAddress: request.shipAddress,
      customerNote: order.note,
      subtotal: new Decimal(trx.subtotal.toString()).toFixed(0),
      shippingFee: new Decimal(trx.shipping_fee.toString()).toFixed(0),
      total: new Decimal(trx.total.toString()).toFixed(0),
      totalQtyKg: items
        .reduce((sum, item) => sum.plus(item.qtyKg), new Decimal(0))
        .toFixed(2),
      payBefore: order.pay_before.toISOString(),
      createdAt: order.created_at.toISOString(),
      items: items.map((item) => ({
        ...item,
        productId: item.productId.toString(),
      })),
      bankAccount,
    };
  }
  return null;
}
