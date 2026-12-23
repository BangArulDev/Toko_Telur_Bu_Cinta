import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";

/** Mengembalikan stok semua barang satu transaksi dan mencatat pergerakannya. */
export async function returnTransactionStock(
  tx: Prisma.TransactionClient,
  params: {
    items: Array<{ product_id: bigint; qty_kg: Prisma.Decimal }>;
    movementType: "release" | "void";
    refType: string;
    transactionId: bigint;
    reason: string;
    actorUserId: string | null;
  },
): Promise<void> {
  const qtyByProductId = new Map<bigint, Decimal>();
  for (const item of params.items) {
    const current = qtyByProductId.get(item.product_id) ?? new Decimal(0);
    qtyByProductId.set(item.product_id, current.plus(item.qty_kg.toString()));
  }

  // Urutan kunci sama dengan pembuatan transaksi agar tidak deadlock
  const productIds = Array.from(qtyByProductId.keys()).sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );

  for (const productId of productIds) {
    const qty = qtyByProductId.get(productId)!.toFixed(2);
    const updated = await tx.$queryRaw<{ qty_after_kg: string }[]>`
      UPDATE stocks
      SET qty_kg = qty_kg + CAST(${qty} AS NUMERIC(12,2))
      WHERE product_id = ${productId}
      RETURNING qty_kg::text AS qty_after_kg
    `;
    if (updated.length === 0) {
      throw new Error("Baris stok produk tidak ditemukan saat mengembalikan stok.");
    }
    await tx.stock_movements.create({
      data: {
        product_id: productId,
        type: params.movementType,
        delta_kg: new Prisma.Decimal(qty),
        qty_after_kg: new Prisma.Decimal(updated[0].qty_after_kg),
        ref_type: params.refType,
        ref_id: params.transactionId,
        reason: params.reason,
        actor_id: params.actorUserId,
      },
    });
  }
}
