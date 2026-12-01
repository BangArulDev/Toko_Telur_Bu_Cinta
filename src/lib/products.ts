import type { Prisma } from "@/generated/prisma/client";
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
  hasTransactions: boolean;
  createdAt: string;
  updatedAt: string;
};

type ProductWithRelations = Prisma.productsGetPayload<{
  include: {
    stocks: { select: { qty_kg: true } };
    _count: { select: { transaction_items: true } };
  };
}>;

export function toAdminProductDto(row: ProductWithRelations): AdminProductDto {
  return {
    id: row.id.toString(),
    name: row.name,
    category: row.category,
    description: row.description,
    pricePerKg: row.price_per_kg.toFixed(0),
    costPerKg: row.cost_per_kg.toFixed(0),
    photoUrl: row.photo_url,
    isActive: row.is_active,
    qtyKg: (row.stocks?.qty_kg ?? 0).toString(),
    hasTransactions: row._count.transaction_items > 0,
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
    include: {
      stocks: { select: { qty_kg: true } },
      _count: { select: { transaction_items: true } },
    },
    orderBy: { id: "asc" },
  });

  return rows.map(toAdminProductDto);
}
