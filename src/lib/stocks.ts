import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";
import { DEFAULT_SET_STOCK_REASON } from "./validation/stock";

export const DEFAULT_LOW_STOCK_THRESHOLD_KG = new Decimal("5.00");
const ZERO_DECIMAL = new Decimal("0.00");

export type StockMutationType = "restock" | "adjustment";
export type StockMutationRefType = "manual_restock" | "manual_adjustment";

export type AdminStockDto = {
  productId: string;
  name: string;
  category: string | null;
  isActive: boolean;
  qtyKg: string;
  thresholdKg: string;
  isLowStock: boolean;
  updatedAt: string;
};

export type StockMovementDto = {
  id: string;
  productId: string;
  type: string;
  deltaKg: string;
  qtyAfterKg: string;
  refType: string | null;
  reason: string | null;
  actorName: string | null;
  createdAt: string;
};

type ProductWithStockRow = {
  id: bigint;
  name: string;
  category: string | null;
  is_active: boolean;
  updated_at: Date;
  stocks: {
    qty_kg: Prisma.Decimal;
    threshold_kg: Prisma.Decimal | null;
    updated_at: Date;
  } | null;
};

export function parseGlobalThresholdValue(rawValue: unknown): Decimal {
  if (typeof rawValue === "object" && rawValue !== null && "kg" in rawValue) {
    const rawKg = (rawValue as { kg?: unknown }).kg;
    if (typeof rawKg === "number" || typeof rawKg === "string") {
      try {
        const parsed = new Decimal(String(rawKg));
        if (parsed.isFinite() && !parsed.isNegative()) {
          return parsed.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        }
      } catch {
        return DEFAULT_LOW_STOCK_THRESHOLD_KG;
      }
    }
  }
  return DEFAULT_LOW_STOCK_THRESHOLD_KG;
}

export async function getLowStockThresholdKg(
  db: typeof prisma = prisma,
): Promise<Decimal> {
  const setting = await db.store_settings.findUnique({
    where: { key: "low_stock_threshold" },
    select: { value: true },
  });
  return parseGlobalThresholdValue(setting?.value ?? null);
}

export function toAdminStockDto(
  row: ProductWithStockRow,
  globalThreshold: Decimal,
): AdminStockDto {
  const qtyDecimal = row.stocks
    ? new Decimal(row.stocks.qty_kg.toString())
    : ZERO_DECIMAL;
  const thresholdDecimal = row.stocks?.threshold_kg
    ? new Decimal(row.stocks.threshold_kg.toString())
    : globalThreshold;

  return {
    productId: row.id.toString(),
    name: row.name,
    category: row.category,
    isActive: row.is_active,
    qtyKg: qtyDecimal.toFixed(2),
    thresholdKg: thresholdDecimal.toFixed(2),
    isLowStock: row.is_active && qtyDecimal.lessThanOrEqualTo(thresholdDecimal),
    updatedAt: (row.stocks?.updated_at ?? row.updated_at).toISOString(),
  };
}

export async function listAdminStocks(filters?: {
  q?: string;
  lowOnly?: boolean;
}): Promise<{ items: AdminStockDto[]; globalThresholdKg: string }> {
  const q = filters?.q?.trim() ?? "";
  const lowOnly = Boolean(filters?.lowOnly);

  const where: Prisma.productsWhereInput = {};
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { category: { contains: q, mode: "insensitive" } },
    ];
  }

  const [globalThreshold, rows] = await Promise.all([
    getLowStockThresholdKg(),
    prisma.products.findMany({
      where,
      select: {
        id: true,
        name: true,
        category: true,
        is_active: true,
        updated_at: true,
        stocks: {
          select: {
            qty_kg: true,
            threshold_kg: true,
            updated_at: true,
          },
        },
      },
      orderBy: { id: "asc" },
    }),
  ]);

  const mapped = rows.map((row) => toAdminStockDto(row, globalThreshold));
  const items = lowOnly ? mapped.filter((item) => item.isLowStock) : mapped;

  return {
    items,
    globalThresholdKg: globalThreshold.toFixed(2),
  };
}

export type StockMovementsResult =
  | { kind: "not_found" }
  | {
      kind: "ok";
      product: AdminStockDto;
      items: StockMovementDto[];
    };

export async function listProductStockMovements(
  productId: bigint,
): Promise<StockMovementsResult> {
  const [globalThreshold, productRow, movementRows] = await Promise.all([
    getLowStockThresholdKg(),
    prisma.products.findUnique({
      where: { id: productId },
      select: {
        id: true,
        name: true,
        category: true,
        is_active: true,
        updated_at: true,
        stocks: {
          select: {
            qty_kg: true,
            threshold_kg: true,
            updated_at: true,
          },
        },
      },
    }),
    prisma.stock_movements.findMany({
      where: { product_id: productId },
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
      take: 100,
      select: {
        id: true,
        product_id: true,
        type: true,
        delta_kg: true,
        qty_after_kg: true,
        ref_type: true,
        reason: true,
        created_at: true,
        users: {
          select: {
            name: true,
            username: true,
          },
        },
      },
    }),
  ]);

  if (!productRow) {
    return { kind: "not_found" };
  }

  return {
    kind: "ok",
    product: toAdminStockDto(productRow, globalThreshold),
    items: movementRows.map((row) => ({
      id: row.id.toString(),
      productId: row.product_id.toString(),
      type: row.type,
      deltaKg: new Decimal(row.delta_kg.toString()).toFixed(2),
      qtyAfterKg: new Decimal(row.qty_after_kg.toString()).toFixed(2),
      refType: row.ref_type,
      reason: row.reason,
      actorName: row.users ? row.users.name || row.users.username : null,
      createdAt: row.created_at.toISOString(),
    })),
  };
}

export type ApplyStockMutationResult =
  | { kind: "not_found" }
  | { kind: "insufficient_stock"; message: string }
  | {
      kind: "ok";
      item: AdminStockDto;
      movement: StockMovementDto;
    };

export async function applyStockMutation(params: {
  productId: bigint;
  type: StockMutationType;
  deltaKg: string;
  reason: string;
  actorUserId: string | null;
}): Promise<ApplyStockMutationResult> {
  const refType: StockMutationRefType =
    params.type === "restock" ? "manual_restock" : "manual_adjustment";

  const globalThreshold = await getLowStockThresholdKg();

  return prisma.$transaction(
    async (tx) => {
      // Kunci baris stocks agar serentak dengan restok/koreksi/hapus ter-serialisasi
      const lockedRows = await tx.$queryRaw<{ product_id: bigint }[]>`
        SELECT product_id FROM stocks WHERE product_id = ${params.productId} FOR UPDATE
      `;
      if (lockedRows.length === 0) {
        return { kind: "not_found" };
      }

      // Satu UPDATE atomik di database, tolak jika hasil < 0 (tanpa pola baca-lalu-tulis)
      const updatedRows = await tx.$queryRaw<{ qty_after_kg: string }[]>`
        UPDATE stocks
        SET qty_kg = qty_kg + CAST(${params.deltaKg} AS NUMERIC(12,2))
        WHERE product_id = ${params.productId}
          AND qty_kg + CAST(${params.deltaKg} AS NUMERIC(12,2)) >= 0
        RETURNING qty_kg::text AS qty_after_kg
      `;

      if (updatedRows.length === 0) {
        return {
          kind: "insufficient_stock",
          message: "Stok tidak mencukupi. Stok akhir tidak boleh kurang dari 0,00 kg.",
        };
      }

      const qtyAfterDecimal = new Decimal(updatedRows[0].qty_after_kg).toFixed(2);
      const deltaDecimal = new Decimal(params.deltaKg).toFixed(2);

      const movement = await tx.stock_movements.create({
        data: {
          product_id: params.productId,
          type: params.type,
          delta_kg: new Prisma.Decimal(deltaDecimal),
          qty_after_kg: new Prisma.Decimal(qtyAfterDecimal),
          ref_type: refType,
          reason: params.reason,
          actor_id: params.actorUserId,
        },
        select: {
          id: true,
          product_id: true,
          type: true,
          delta_kg: true,
          qty_after_kg: true,
          ref_type: true,
          reason: true,
          created_at: true,
          users: {
            select: {
              name: true,
              username: true,
            },
          },
        },
      });

      const productRow = await tx.products.findUniqueOrThrow({
        where: { id: params.productId },
        select: {
          id: true,
          name: true,
          category: true,
          is_active: true,
          updated_at: true,
          stocks: {
            select: {
              qty_kg: true,
              threshold_kg: true,
              updated_at: true,
            },
          },
        },
      });

      return {
        kind: "ok",
        item: toAdminStockDto(productRow, globalThreshold),
        movement: {
          id: movement.id.toString(),
          productId: movement.product_id.toString(),
          type: movement.type,
          deltaKg: new Decimal(movement.delta_kg.toString()).toFixed(2),
          qtyAfterKg: new Decimal(movement.qty_after_kg.toString()).toFixed(2),
          refType: movement.ref_type,
          reason: movement.reason,
          actorName: movement.users
            ? movement.users.name || movement.users.username
            : null,
          createdAt: movement.created_at.toISOString(),
        },
      };
    },
    { maxWait: 10000, timeout: 15000 },
  );
}

export type SetStockToTargetResult =
  | { kind: "not_found" }
  | { kind: "no_change"; message: string }
  | {
      kind: "ok";
      item: AdminStockDto;
      movement: StockMovementDto;
    };

export async function setStockToTarget(params: {
  productId: bigint;
  targetQtyKg: string;
  reason?: string | null;
  actorUserId: string | null;
}): Promise<SetStockToTargetResult> {
  const effectiveReason = params.reason?.trim() || DEFAULT_SET_STOCK_REASON;
  const targetDec = new Decimal(params.targetQtyKg).toDecimalPlaces(
    2,
    Decimal.ROUND_HALF_UP,
  );
  const targetStr = targetDec.toFixed(2);
  const globalThreshold = await getLowStockThresholdKg();

  return prisma.$transaction(
    async (tx) => {
      const lockedRows = await tx.$queryRaw<
        { product_id: bigint; qty_kg: string }[]
      >`
        SELECT product_id, qty_kg::text AS qty_kg
        FROM stocks
        WHERE product_id = ${params.productId}
        FOR UPDATE
      `;
      if (lockedRows.length === 0) {
        return { kind: "not_found" };
      }

      const currentDec = new Decimal(lockedRows[0].qty_kg);
      const deltaDec = targetDec.minus(currentDec);
      if (deltaDec.isZero()) {
        return {
          kind: "no_change",
          message:
            "Stok saat ini sudah sama dengan angka yang dimasukkan (selisih 0,00 kg).",
        };
      }

      const deltaStr = deltaDec.toFixed(2);
      const updatedRows = await tx.$queryRaw<{ qty_after_kg: string }[]>`
        UPDATE stocks
        SET qty_kg = CAST(${targetStr} AS NUMERIC(12,2))
        WHERE product_id = ${params.productId}
          AND CAST(${targetStr} AS NUMERIC(12,2)) >= 0
        RETURNING qty_kg::text AS qty_after_kg
      `;

      const qtyAfterStr = new Decimal(updatedRows[0].qty_after_kg).toFixed(2);

      const movement = await tx.stock_movements.create({
        data: {
          product_id: params.productId,
          type: "adjustment",
          delta_kg: new Prisma.Decimal(deltaStr),
          qty_after_kg: new Prisma.Decimal(qtyAfterStr),
          ref_type: "manual_adjustment",
          reason: effectiveReason,
          actor_id: params.actorUserId,
        },
        select: {
          id: true,
          product_id: true,
          type: true,
          delta_kg: true,
          qty_after_kg: true,
          ref_type: true,
          reason: true,
          created_at: true,
          users: {
            select: {
              name: true,
              username: true,
            },
          },
        },
      });

      const productRow = await tx.products.findUniqueOrThrow({
        where: { id: params.productId },
        select: {
          id: true,
          name: true,
          category: true,
          is_active: true,
          updated_at: true,
          stocks: {
            select: {
              qty_kg: true,
              threshold_kg: true,
              updated_at: true,
            },
          },
        },
      });

      return {
        kind: "ok",
        item: toAdminStockDto(productRow, globalThreshold),
        movement: {
          id: movement.id.toString(),
          productId: movement.product_id.toString(),
          type: movement.type,
          deltaKg: new Decimal(movement.delta_kg.toString()).toFixed(2),
          qtyAfterKg: new Decimal(movement.qty_after_kg.toString()).toFixed(2),
          refType: movement.ref_type,
          reason: movement.reason,
          actorName: movement.users
            ? movement.users.name || movement.users.username
            : null,
          createdAt: movement.created_at.toISOString(),
        },
      };
    },
    { maxWait: 10000, timeout: 15000 },
  );
}
