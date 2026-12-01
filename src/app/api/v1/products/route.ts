import Decimal from "decimal.js";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { withApiAuth } from "@/lib/dal";
import { prisma } from "@/lib/db";
import {
  ADMIN_PRODUCT_INCLUDE,
  listAdminProducts,
  toAdminProductDto,
} from "@/lib/products";
import { createProductSchema } from "@/lib/validation/product";

function formatFieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join(".") || "_form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

export async function GET(request: Request) {
  return withApiAuth(request, ["admin"], async () => {
    const url = new URL(request.url);
    const q = url.searchParams.get("q") ?? "";
    const rawStatus = url.searchParams.get("status");
    const status =
      rawStatus === "active" || rawStatus === "inactive" ? rawStatus : "all";

    const items = await listAdminProducts({ q, status });
    return NextResponse.json({ items, total: items.length }, { status: 200 });
  });
}

export async function POST(request: Request) {
  return withApiAuth(request, ["admin"], async (user) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Format permintaan tidak valid." } },
        { status: 400 },
      );
    }

    const parsed = createProductSchema.safeParse(body);
    if (!parsed.success) {
      const fieldErrors = formatFieldErrors(parsed.error.issues);
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Data produk tidak valid.",
            fieldErrors,
          },
        },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const initialStockDec = new Decimal(data.initialStockKg);

    try {
      const created = await prisma.$transaction(async (tx) => {
        const product = await tx.products.create({
          data: {
            name: data.name,
            category: data.category,
            description: data.description,
            price_per_kg: new Prisma.Decimal(data.pricePerKg),
            cost_per_kg: new Prisma.Decimal(data.costPerKg),
            photo_url: data.photoUrl,
            is_active: true,
          },
        });

        await tx.stocks.create({
          data: {
            product_id: product.id,
            qty_kg: new Prisma.Decimal(data.initialStockKg),
          },
        });

        if (initialStockDec.greaterThan(0)) {
          await tx.stock_movements.create({
            data: {
              product_id: product.id,
              type: "restock",
              delta_kg: new Prisma.Decimal(data.initialStockKg),
              qty_after_kg: new Prisma.Decimal(data.initialStockKg),
              ref_type: "initial_stock",
              reason: "Stok awal produk",
              actor_id: user.id,
            },
          });
        }

        return tx.products.findUniqueOrThrow({
          where: { id: product.id },
          include: ADMIN_PRODUCT_INCLUDE,
        });
      }, { maxWait: 10000, timeout: 15000 });

      return NextResponse.json({ item: toAdminProductDto(created) }, { status: 201 });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return NextResponse.json(
          {
            error: {
              code: "DUPLICATE_NAME",
              message: "Nama produk sudah digunakan. Gunakan nama lain.",
              fieldErrors: { name: "Nama produk sudah digunakan. Gunakan nama lain." },
            },
          },
          { status: 409 },
        );
      }
      throw error;
    }
  });
}
