import Decimal from "decimal.js";
import type { Prisma } from "@/generated/prisma/client";
import { POS_REQUEST_ACTION } from "./audit";
import type { PosTransactionSummary } from "./pos-calc";

const POS_REQUEST_ENTITY = "pos_request";

/**
 * Mencari transaksi yang sudah tersimpan untuk kiriman yang sama. Panggil setelah
 * stok dikunci agar dua kiriman serentak tidak sama-sama lolos.
 */
export async function findSavedPosTransaction(
  tx: Prisma.TransactionClient,
  requestId: string,
  cashierUserId: string | null,
): Promise<PosTransactionSummary | null> {
  const saved = await tx.audit_logs.findFirst({
    where: { entity: POS_REQUEST_ENTITY, entity_id: requestId },
    select: { detail: true },
  });
  const detail = saved?.detail;
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) return null;
  if (typeof detail.trxNo !== "string") return null;

  const trx = await tx.transactions.findFirst({
    where: { trx_no: detail.trxNo, cashier_id: cashierUserId, source: "pos" },
    include: { transaction_items: { select: { qty_kg: true } } },
  });
  if (!trx) return null;

  return {
    id: trx.id.toString(),
    trxNo: trx.trx_no,
    subtotal: new Decimal(trx.subtotal.toString()).toFixed(0),
    total: new Decimal(trx.total.toString()).toFixed(0),
    paidAmount: new Decimal(trx.paid_amount?.toString() ?? "0").toFixed(0),
    changeAmount: new Decimal(trx.change_amount?.toString() ?? "0").toFixed(0),
    totalQtyKg: trx.transaction_items
      .reduce((sum, item) => sum.plus(item.qty_kg.toString()), new Decimal(0))
      .toFixed(2),
    soldAt: (trx.sold_at ?? trx.created_at).toISOString(),
    itemCount: trx.transaction_items.length,
  };
}

export async function rememberPosRequest(
  tx: Prisma.TransactionClient,
  requestId: string,
  trxNo: string,
): Promise<void> {
  await tx.audit_logs.create({
    data: {
      action: POS_REQUEST_ACTION,
      entity: POS_REQUEST_ENTITY,
      entity_id: requestId,
      detail: { trxNo },
    },
  });
}
