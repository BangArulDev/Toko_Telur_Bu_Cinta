import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";

export type AdminProductDto = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  pricePerKg: string;
  costPerKg: string;
  photoUrl: string | null;
  isActive: boolean;
  qtyKg: string;
  /** Ambang khusus produk; null berarti memakai ambang bawaan toko. */
  thresholdKg: string | null;
  hasTransactions: boolean;
  canDelete: boolean;
  createdAt: string;
  updatedAt: string;
};

export const ADMIN_PRODUCT_INCLUDE = {
  stocks: { select: { qty_kg: true, threshold_kg: true } },
  _count: { select: { transaction_items: true } },
  stock_movements: {
    select: { id: true, type: true, ref_type: true, reason: true },
    take: 2,
  },
} as const;

const ZERO_DECIMAL = new Decimal("0");

type ProductWithRelations = Prisma.productsGetPayload<{
  include: typeof ADMIN_PRODUCT_INCLUDE;
}>;

export function toAdminProductDto(row: ProductWithRelations): AdminProductDto {
  const qtyDecimal = row.stocks
    ? new Decimal(row.stocks.qty_kg.toString())
    : ZERO_DECIMAL;
  const txCount = row._count.transaction_items;

  return {
    id: row.id.toString(),
    name: row.name,
    category: row.category,
    description: row.description,
    pricePerKg: new Decimal(row.price_per_kg.toString()).toFixed(0),
    costPerKg: new Decimal(row.cost_per_kg.toString()).toFixed(0),
    photoUrl: row.photo_url,
    isActive: row.is_active,
    qtyKg: qtyDecimal.toFixed(2),
    thresholdKg: row.stocks?.threshold_kg
      ? new Decimal(row.stocks.threshold_kg.toString()).toFixed(2)
      : null,
    hasTransactions: txCount > 0,
    canDelete: canHardDeleteProduct({
      txCount,
      movements: row.stock_movements,
    }),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function listAdminProducts(filters?: {
  q?: string;
  status?: "all" | "active" | "inactive";
}): Promise<AdminProductDto[]> {
  const q = filters?.q?.trim() ?? "";
  const status = filters?.status ?? "all";

  const where: Prisma.productsWhereInput = {};
  if (status === "active") where.is_active = true;
  if (status === "inactive") where.is_active = false;
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { category: { contains: q, mode: "insensitive" } },
    ];
  }

  const rows = await prisma.products.findMany({
    where,
    include: ADMIN_PRODUCT_INCLUDE,
    orderBy: { id: "asc" },
  });

  return rows.map(toAdminProductDto);
}

export type StockMovementSummary = {
  type: string;
  ref_type: string | null;
  reason: string | null;
};

export function isInitialStockMovement(movement: StockMovementSummary): boolean {
  if (movement.ref_type === "initial_stock") {
    return true;
  }
  // Cadangan untuk data lama sebelum kolom ref_type diisi 'initial_stock'
  const isEmptyRefType =
    movement.ref_type === null || movement.ref_type.trim() === "";
  return (
    isEmptyRefType &&
    movement.type === "restock" &&
    (movement.reason === "Stok awal produk" || movement.reason === "Stok awal seed produk")
  );
}

export function canHardDeleteProduct(params: {
  mode?: string | null;
  txCount: number;
  movements: StockMovementSummary[];
}): boolean {
  if (params.mode === "deactivate" || params.txCount > 0) {
    return false;
  }
  if (params.movements.length === 0) {
    return true;
  }
  return params.movements.length === 1 && isInitialStockMovement(params.movements[0]);
}

export function isForeignKeyConstraintError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
    return true;
  }
  if (typeof error === "object" && error !== null) {
    const errObj = error as {
      code?: unknown;
      message?: unknown;
      meta?: { driverAdapterError?: { cause?: { originalCode?: unknown; code?: unknown } } };
    };
    if (errObj.code === "P2003" || errObj.code === "23503") return true;
    const cause = errObj.meta?.driverAdapterError?.cause;
    if (cause?.code === "23503" || cause?.originalCode === "23503") return true;
    if (
      typeof errObj.message === "string" &&
      (errObj.message.includes("P2003") ||
        errObj.message.includes("23503") ||
        errObj.message.toLowerCase().includes("foreign key constraint"))
    ) {
      return true;
    }
  }
  return false;
}

export type DeleteProductResult =
  | { kind: "not_found" }
  | { kind: "deactivated"; message: string; item: AdminProductDto }
  | { kind: "deleted"; message: string; id: string };

export async function deleteOrDeactivateProduct(
  productId: bigint,
  options?: {
    mode?: string | null;
    db?: typeof prisma;
  },
): Promise<DeleteProductResult> {
  const db = options?.db ?? prisma;
  const mode = options?.mode ?? null;

  try {
    return await db.$transaction(
      async (tx) => {
        const existing = await tx.products.findUnique({
          where: { id: productId },
          select: { id: true },
        });
        if (!existing) {
          return { kind: "not_found" };
        }

        // Kunci baris stocks agar serentak tidak berbenturan dengan restok/koreksi stok
        await tx.$queryRaw<{ product_id: bigint }[]>`
          SELECT product_id FROM stocks WHERE product_id = ${productId} FOR UPDATE
        `;

        const txCount = await tx.transaction_items.count({
          where: { product_id: productId },
        });
        const movements = await tx.stock_movements.findMany({
          where: { product_id: productId },
          select: { id: true, type: true, ref_type: true, reason: true },
          take: 2,
        });

        if (!canHardDeleteProduct({ mode, txCount, movements })) {
          const updated = await tx.products.update({
            where: { id: productId },
            data: { is_active: false },
            include: ADMIN_PRODUCT_INCLUDE,
          });

          let message = "Produk berhasil dinonaktifkan.";
          if (mode !== "deactivate") {
            message =
              txCount > 0
                ? "Produk memiliki riwayat transaksi sehingga dinonaktifkan."
                : "Produk memiliki riwayat pergerakan stok sehingga dinonaktifkan.";
          }

          return {
            kind: "deactivated",
            message,
            item: toAdminProductDto(updated),
          };
        }

        if (movements.length === 1) {
          await tx.stock_movements.delete({
            where: { id: movements[0].id },
          });
        }
        await tx.stocks.deleteMany({
          where: { product_id: productId },
        });
        await tx.products.delete({
          where: { id: productId },
        });

        return {
          kind: "deleted",
          message: "Produk berhasil dihapus.",
          id: productId.toString(),
        };
      },
      { maxWait: 10000, timeout: 15000 },
    );
  } catch (error) {
    if (isForeignKeyConstraintError(error)) {
      try {
        const updated = await db.products.update({
          where: { id: productId },
          data: { is_active: false },
          include: ADMIN_PRODUCT_INCLUDE,
        });
        return {
          kind: "deactivated",
          message: "Produk memiliki riwayat terkait sehingga dinonaktifkan.",
          item: toAdminProductDto(updated),
        };
      } catch (updateError) {
        if (
          updateError instanceof Prisma.PrismaClientKnownRequestError &&
          updateError.code === "P2025"
        ) {
          return { kind: "not_found" };
        }
        throw updateError;
      }
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      return { kind: "not_found" };
    }
    throw error;
  }
}
