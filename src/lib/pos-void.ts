import { z } from "zod";
import { writeAudit } from "./audit";
import { prisma } from "./db";
import { returnTransactionStock } from "./stock-return";

export const voidPosTransactionSchema = z.object({
  reason: z
    .string({ message: "Alasan pembatalan wajib diisi." })
    .trim()
    .min(3, "Alasan pembatalan minimal 3 karakter.")
    .max(300, "Alasan pembatalan maksimal 300 karakter."),
});

export type VoidPosTransactionResult =
  | { kind: "ok" }
  | { kind: "not_found"; message: string }
  | { kind: "already_void"; message: string };

/** Membatalkan transaksi kasir yang sudah selesai dan mengembalikan stoknya. */
export async function voidPosTransaction(params: {
  trxNo: string;
  reason: string;
  actorUserId: string;
}): Promise<VoidPosTransactionResult> {
  return prisma.$transaction(
    async (tx) => {
      const locked = await tx.$queryRaw<{ id: bigint }[]>`
        SELECT id FROM transactions
        WHERE trx_no = ${params.trxNo} AND source = 'pos'
        FOR UPDATE
      `;
      if (locked.length === 0) {
        return { kind: "not_found", message: "Transaksi kasir tidak ditemukan." };
      }

      const trx = await tx.transactions.findUniqueOrThrow({
        where: { id: locked[0].id },
        select: {
          id: true,
          status: true,
          transaction_items: { select: { product_id: true, qty_kg: true } },
        },
      });
      if (trx.status !== "completed") {
        return { kind: "already_void", message: "Transaksi ini sudah dibatalkan." };
      }

      await returnTransactionStock(tx, {
        items: trx.transaction_items,
        movementType: "void",
        refType: "transaction",
        transactionId: trx.id,
        reason: params.reason,
        actorUserId: params.actorUserId,
      });
      await tx.transactions.update({
        where: { id: trx.id },
        data: {
          status: "void",
          sold_at: null,
          void_reason: params.reason,
          voided_by: params.actorUserId,
          voided_at: new Date(),
        },
      });
      await writeAudit(tx, {
        action: "transaction.void",
        userId: params.actorUserId,
        entity: "transactions",
        entityId: trx.id.toString(),
        subject: `${params.trxNo}: ${params.reason}`,
      });
      return { kind: "ok" };
    },
    { maxWait: 10000, timeout: 15000 },
  );
}
