import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import type { StaffRole } from "./auth";
import { prisma } from "./db";
import { formatKg, formatRupiah } from "./format";
import {
  calculatePosTotals,
  type PosLineInput,
  type PosProductDto,
  type PosTotalsCalculation,
  type PosTransactionSummary,
} from "./pos-calc";
import { findSavedPosTransaction, rememberPosRequest } from "./pos-duplicate";

export {
  calculatePosTotals,
  type PosLineInput,
  type PosProductDto,
  type PosTotalsCalculation,
  type PosTransactionSummary,
};

const ZERO_KG = new Decimal("0.00");

export async function listPosActiveProducts(filters?: {
  q?: string;
}): Promise<PosProductDto[]> {
  const q = filters?.q?.trim() ?? "";
  const where: Prisma.productsWhereInput = {
    is_active: true,
  };
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { category: { contains: q, mode: "insensitive" } },
    ];
  }

  const rows = await prisma.products.findMany({
    where,
    select: {
      id: true,
      name: true,
      category: true,
      price_per_kg: true,
      photo_url: true,
      stocks: { select: { qty_kg: true } },
    },
    orderBy: { id: "asc" },
  });

  return rows.map((row) => ({
    id: row.id.toString(),
    name: row.name,
    category: row.category,
    pricePerKg: new Decimal(row.price_per_kg.toString()).toFixed(0),
    qtyKg: (row.stocks ? new Decimal(row.stocks.qty_kg.toString()) : ZERO_KG).toFixed(2),
    photoUrl: row.photo_url,
  }));
}

export type CreatePosTransactionResult =
  | { kind: "not_found"; message: string }
  | { kind: "inactive_product"; message: string }
  | { kind: "insufficient_stock"; message: string }
  | {
      kind: "insufficient_payment";
      message: string;
      shortfall: string;
      total: string;
    }
  | {
      kind: "ok";
      summary: PosTransactionSummary;
    };

class PosTransactionAbortError extends Error {
  readonly result: Exclude<CreatePosTransactionResult, { kind: "ok" }>;

  constructor(result: Exclude<CreatePosTransactionResult, { kind: "ok" }>) {
    super(result.message);
    this.result = result;
  }
}

export async function createPosTransaction(
  params: {
    items: { productId: bigint; qtyKg: string }[];
    paidAmount: string;
    cashierUserId: string | null;
    /** Sama untuk kiriman ulang, supaya satu penjualan tidak tersimpan dua kali. */
    requestId?: string;
  },
  options?: {
    counterScope?: string;
    afterStockUpdateHook?: (tx: Prisma.TransactionClient) => Promise<void>;
  },
): Promise<CreatePosTransactionResult> {
  const uniqueProductIds = Array.from(
    new Set(params.items.map((item) => item.productId)),
  ).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const counterScope = options?.counterScope ?? "trx";

  try {
    return await prisma.$transaction(
      async (tx) => {
        // Kunci baris stocks berurutan per product_id ASC agar tidak terjadi deadlock
        await tx.$queryRaw<{ product_id: bigint }[]>`
          SELECT product_id FROM stocks
          WHERE product_id IN (${Prisma.join(uniqueProductIds)})
          ORDER BY product_id ASC
          FOR UPDATE
        `;

        if (params.requestId) {
          const saved = await findSavedPosTransaction(
            tx,
            params.requestId,
            params.cashierUserId,
          );
          if (saved) return { kind: "ok", summary: saved };
        }

        const productRows = await tx.products.findMany({
          where: { id: { in: uniqueProductIds } },
          select: {
            id: true,
            name: true,
            price_per_kg: true,
            cost_per_kg: true,
            is_active: true,
            stocks: { select: { qty_kg: true } },
          },
        });

        const productMap = new Map(productRows.map((p) => [p.id.toString(), p]));

        for (const pid of uniqueProductIds) {
          const prod = productMap.get(pid.toString());
          if (!prod || !prod.stocks) {
            throw new PosTransactionAbortError({
              kind: "not_found",
              message: "Salah satu produk tidak ditemukan.",
            });
          }
          if (!prod.is_active) {
            throw new PosTransactionAbortError({
              kind: "inactive_product",
              message: `Produk "${prod.name}" sedang nonaktif dan tidak dapat dijual.`,
            });
          }
        }

        const calcLines = params.items.map((item) => {
          const prod = productMap.get(item.productId.toString())!;
          return {
            qtyKg: item.qtyKg,
            unitPrice: prod.price_per_kg.toString(),
          };
        });

        const totals = calculatePosTotals(calcLines, params.paidAmount);
        if (new Decimal(totals.shortfall).greaterThan(0)) {
          throw new PosTransactionAbortError({
            kind: "insufficient_payment",
            message: `Uang bayar kurang ${formatRupiah(totals.shortfall)}.`,
            shortfall: totals.shortfall,
            total: totals.total,
          });
        }

        // Agregasi kuantitas per productId (mis. bila satu produk ada di >1 baris seperti K16)
        const qtyByProductId = new Map<string, Decimal>();
        for (const item of params.items) {
          const key = item.productId.toString();
          const current = qtyByProductId.get(key) ?? ZERO_KG;
          qtyByProductId.set(key, current.plus(item.qtyKg));
        }

        const stockAfterByProductId = new Map<string, { deltaKg: Decimal; qtyAfterKg: string }>();

        for (const pid of uniqueProductIds) {
          const key = pid.toString();
          const prod = productMap.get(key)!;
          const totalQtyNeeded = qtyByProductId.get(key)!;
          const qtyNeededStr = totalQtyNeeded.toFixed(2);

          const updatedRows = await tx.$queryRaw<{ qty_after_kg: string }[]>`
            UPDATE stocks
            SET qty_kg = qty_kg - CAST(${qtyNeededStr} AS NUMERIC(12,2))
            WHERE product_id = ${pid}
              AND qty_kg >= CAST(${qtyNeededStr} AS NUMERIC(12,2))
            RETURNING qty_kg::text AS qty_after_kg
          `;

          if (updatedRows.length === 0) {
            const remainingStr = formatKg(prod.stocks!.qty_kg.toString());
            throw new PosTransactionAbortError({
              kind: "insufficient_stock",
              message: `Stok "${prod.name}" tidak mencukupi. Stok hanya ${remainingStr}.`,
            });
          }

          stockAfterByProductId.set(key, {
            deltaKg: totalQtyNeeded.negated(),
            qtyAfterKg: new Decimal(updatedRows[0].qty_after_kg).toFixed(2),
          });
        }

        if (options?.afterStockUpdateHook) {
          await options.afterStockUpdateHook(tx);
        }

        // Nomor transaksi harian atomik pada zona waktu Asia/Jakarta
        const counterRows = await tx.$queryRaw<{ ymd: string; last_no: number }[]>`
          INSERT INTO daily_counters (scope, day, last_no)
          VALUES (${counterScope}, (now() AT TIME ZONE 'Asia/Jakarta')::date, 1)
          ON CONFLICT (scope, day)
          DO UPDATE SET last_no = daily_counters.last_no + 1
          RETURNING to_char(day, 'YYYYMMDD') AS ymd, last_no
        `;

        const trxNo = `TRX-${counterRows[0].ymd}-${String(counterRows[0].last_no).padStart(4, "0")}`;
        const soldAt = new Date();

        const createdTrx = await tx.transactions.create({
          data: {
            trx_no: trxNo,
            source: "pos",
            status: "completed",
            sold_at: soldAt,
            subtotal: new Prisma.Decimal(totals.subtotal),
            shipping_fee: new Prisma.Decimal("0"),
            total: new Prisma.Decimal(totals.total),
            paid_amount: new Prisma.Decimal(params.paidAmount),
            change_amount: new Prisma.Decimal(totals.change),
            cashier_id: params.cashierUserId,
          },
          select: {
            id: true,
            trx_no: true,
            sold_at: true,
          },
        });

        if (params.requestId) {
          await rememberPosRequest(tx, params.requestId, trxNo);
        }

        await tx.transaction_items.createMany({
          data: params.items.map((item, idx) => {
            const prod = productMap.get(item.productId.toString())!;
            return {
              transaction_id: createdTrx.id,
              product_id: item.productId,
              product_name: prod.name,
              qty_kg: new Prisma.Decimal(item.qtyKg),
              unit_price: prod.price_per_kg,
              unit_cost: prod.cost_per_kg,
              line_total: new Prisma.Decimal(totals.lineTotals[idx]),
            };
          }),
        });

        await tx.stock_movements.createMany({
          data: uniqueProductIds.map((pid) => {
            const stockUpdate = stockAfterByProductId.get(pid.toString())!;
            return {
              product_id: pid,
              type: "pos_sale",
              delta_kg: new Prisma.Decimal(stockUpdate.deltaKg.toFixed(2)),
              qty_after_kg: new Prisma.Decimal(stockUpdate.qtyAfterKg),
              ref_type: "pos_transaction",
              ref_id: createdTrx.id,
              reason: null,
              actor_id: params.cashierUserId,
            };
          }),
        });

        return {
          kind: "ok",
          summary: {
            id: createdTrx.id.toString(),
            trxNo: createdTrx.trx_no,
            subtotal: totals.subtotal,
            total: totals.total,
            paidAmount: params.paidAmount,
            changeAmount: totals.change,
            totalQtyKg: totals.totalQtyKg,
            soldAt: (createdTrx.sold_at ?? soldAt).toISOString(),
            itemCount: params.items.length,
          },
        };
      },
      { maxWait: 10000, timeout: 15000 },
    );
  } catch (error) {
    if (error instanceof PosTransactionAbortError) {
      return error.result;
    }
    throw error;
  }
}

export type StoreReceiptProfile = {
  name: string;
  address: string;
  phone: string;
};

export type PosReceiptItemDto = {
  id: string;
  productName: string;
  qtyKg: string;
  unitPrice: string;
  lineTotal: string;
};

export type PosReceiptDto = {
  id: string;
  trxNo: string;
  source: string;
  status: string;
  voidReason: string | null;
  soldAt: string;
  cashierName: string;
  store: StoreReceiptProfile;
  items: PosReceiptItemDto[];
  rawItemsSum: string;
  roundingDiff: string;
  hasRoundingDiff: boolean;
  total: string;
  paidAmount: string;
  changeAmount: string;
};

export type PosHistoryItemDto = {
  id: string;
  trxNo: string;
  isVoid: boolean;
  soldAt: string;
  total: string;
  cashierName: string;
};

function readSettingString(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (typeof record.value === "string") {
      return record.value.trim();
    }
  }
  return "";
}

export function parseStoreReceiptProfile(
  rows: Array<{ key: string; value: unknown }>,
): StoreReceiptProfile {
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const rawProfile = byKey.get("store_profile");
  const profileObj =
    rawProfile && typeof rawProfile === "object" && !Array.isArray(rawProfile)
      ? (rawProfile as Record<string, unknown>)
      : null;

  const profileName =
    profileObj && typeof profileObj.name === "string" ? profileObj.name.trim() : "";
  const profileAddress =
    profileObj && typeof profileObj.address === "string" ? profileObj.address.trim() : "";
  const profilePhone =
    profileObj && typeof profileObj.phone === "string" ? profileObj.phone.trim() : "";

  return {
    name: profileName || readSettingString(byKey.get("store_name")),
    address: profileAddress || readSettingString(byKey.get("store_address")),
    phone: profilePhone || readSettingString(byKey.get("store_phone")),
  };
}

export async function getStoreReceiptProfile(
  db: typeof prisma = prisma,
): Promise<StoreReceiptProfile> {
  const rows = await db.store_settings.findMany({
    where: {
      key: { in: ["store_profile", "store_name", "store_address", "store_phone"] },
    },
    select: { key: true, value: true },
  });
  return parseStoreReceiptProfile(rows);
}

export async function getPosReceiptByTrxNo(
  trxNo: string,
  db: typeof prisma = prisma,
): Promise<PosReceiptDto | null> {
  const normalizedTrxNo = trxNo.trim();
  if (!normalizedTrxNo) return null;

  const [trx, store] = await Promise.all([
    db.transactions.findUnique({
      where: { trx_no: normalizedTrxNo },
      select: {
        id: true,
        trx_no: true,
        source: true,
        status: true,
        sold_at: true,
        created_at: true,
        void_reason: true,
        shipping_fee: true,
        total: true,
        paid_amount: true,
        change_amount: true,
        users_transactions_cashier_idTousers: {
          select: { name: true },
        },
        transaction_items: {
          select: {
            id: true,
            product_name: true,
            qty_kg: true,
            unit_price: true,
            line_total: true,
          },
          orderBy: { id: "asc" },
        },
      },
    }),
    getStoreReceiptProfile(db),
  ]);

  if (!trx) return null;

  let rawItemsSumDec = new Decimal("0.00");
  const items: PosReceiptItemDto[] = trx.transaction_items.map((item) => {
    const lineTotalDec = new Decimal(item.line_total.toString()).toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );
    rawItemsSumDec = rawItemsSumDec.plus(lineTotalDec);
    return {
      id: item.id.toString(),
      productName: item.product_name,
      qtyKg: new Decimal(item.qty_kg.toString()).toFixed(2),
      unitPrice: new Decimal(item.unit_price.toString()).toFixed(0),
      lineTotal: lineTotalDec.toFixed(2),
    };
  });

  const totalDec = new Decimal(trx.total.toString()).toDecimalPlaces(
    0,
    Decimal.ROUND_HALF_UP,
  );
  const shippingDec = new Decimal(trx.shipping_fee.toString()).toDecimalPlaces(
    0,
    Decimal.ROUND_HALF_UP,
  );
  const roundingDiffDec = totalDec.minus(rawItemsSumDec).minus(shippingDec);
  const paidDec = trx.paid_amount
    ? new Decimal(trx.paid_amount.toString()).toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    : totalDec;
  const changeDec = trx.change_amount
    ? new Decimal(trx.change_amount.toString()).toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    : new Decimal("0");

  return {
    id: trx.id.toString(),
    trxNo: trx.trx_no,
    source: trx.source,
    status: trx.status,
    voidReason: trx.void_reason,
    soldAt: (trx.sold_at ?? trx.created_at).toISOString(),
    cashierName: trx.users_transactions_cashier_idTousers?.name ?? "",
    store,
    items,
    rawItemsSum: rawItemsSumDec.toFixed(2),
    roundingDiff: roundingDiffDec.toFixed(2),
    hasRoundingDiff: !roundingDiffDec.isZero(),
    total: totalDec.toFixed(0),
    paidAmount: paidDec.toFixed(0),
    changeAmount: changeDec.toFixed(0),
  };
}

const JAKARTA_YMD_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function getJakartaDayRange(now: Date = new Date()): {
  ymd: string;
  start: Date;
  end: Date;
} {
  const parts = JAKARTA_YMD_FORMATTER.formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  const ymd = `${year}-${month}-${day}`;
  const start = new Date(`${ymd}T00:00:00+07:00`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { ymd, start, end };
}

/** Transaksi yang lebih lama dibuka lewat Laporan. */
export const MAX_HISTORY_ROWS = 200;

export async function listPosTransactionHistory(
  params: { role: StaffRole; now?: Date },
  db: typeof prisma = prisma,
): Promise<PosHistoryItemDto[]> {
  const where: Prisma.transactionsWhereInput = {
    source: "pos",
    status: { in: ["completed", "void"] },
  };

  if (params.role === "cashier") {
    const { start, end } = getJakartaDayRange(params.now);
    // sold_at kosong pada transaksi yang dibatalkan, jadi pakai waktu dibuat
    where.OR = [
      { sold_at: { gte: start, lt: end } },
      { status: "void", created_at: { gte: start, lt: end } },
    ];
  }

  const rows = await db.transactions.findMany({
    where,
    select: {
      id: true,
      trx_no: true,
      status: true,
      sold_at: true,
      created_at: true,
      total: true,
      users_transactions_cashier_idTousers: {
        select: { name: true },
      },
    },
    orderBy: [{ created_at: "desc" }, { id: "desc" }],
    take: MAX_HISTORY_ROWS,
  });

  return rows.map((row) => ({
    id: row.id.toString(),
    trxNo: row.trx_no,
    isVoid: row.status === "void",
    soldAt: (row.sold_at ?? row.created_at).toISOString(),
    total: new Decimal(row.total.toString()).toFixed(0),
    cashierName: row.users_transactions_cashier_idTousers?.name ?? "",
  }));
}
