import { prisma } from "./db";
import { RELEASABLE_ORDER_INCLUDE, releaseOnlineOrder } from "./order-release";

const EXPIRED_REASON = "Melewati batas waktu pembayaran atau konfirmasi";
const MAX_ORDERS_PER_RUN = 20;
const MIN_INTERVAL_MS = 30_000;

let lastRunMs = 0;

async function expireOrder(orderId: bigint): Promise<boolean> {
  return prisma.$transaction(
    async (tx) => {
      // Diperiksa ulang setelah dikunci: pesanan bisa saja baru dibayar atau
      // sudah ditutup proses lain, sehingga stok tidak pernah kembali dua kali
      const locked = await tx.$queryRaw<{ id: bigint }[]>`
        SELECT id FROM online_orders
        WHERE id = ${orderId} AND status = 'pending_payment' AND pay_before <= now()
        FOR UPDATE SKIP LOCKED
      `;
      if (locked.length === 0) return false;

      const order = await tx.online_orders.findUniqueOrThrow({
        where: { id: orderId },
        include: RELEASABLE_ORDER_INCLUDE,
      });
      await releaseOnlineOrder(tx, {
        order,
        nextStatus: "expired",
        reason: EXPIRED_REASON,
        actorUserId: null,
        actorType: "system",
      });
      return true;
    },
    { maxWait: 10000, timeout: 15000 },
  );
}

/** Menutup pesanan yang lewat batas waktu. Aman dijalankan berulang kali. */
export async function expireOverdueOrders(): Promise<number> {
  const overdue = await prisma.$queryRaw<{ id: bigint }[]>`
    SELECT id FROM online_orders
    WHERE status = 'pending_payment' AND pay_before <= now()
    ORDER BY pay_before ASC
    LIMIT ${MAX_ORDERS_PER_RUN}
  `;
  let expiredCount = 0;
  for (const { id } of overdue) {
    if (await expireOrder(id)) expiredCount += 1;
  }
  return expiredCount;
}

/**
 * Dipanggil saat halaman atau API yang bergantung pada stok dibuka, sehingga tidak
 * perlu penjadwal terpisah. Kegagalan di sini tidak boleh menggagalkan halaman.
 */
export async function expireOverdueOrdersOnVisit(options?: {
  force?: boolean;
}): Promise<void> {
  const nowMs = Date.now();
  if (!options?.force && nowMs - lastRunMs < MIN_INTERVAL_MS) return;
  lastRunMs = nowMs;
  try {
    await expireOverdueOrders();
  } catch (error) {
    console.error("Gagal menutup pesanan kedaluwarsa:", error);
  }
}
