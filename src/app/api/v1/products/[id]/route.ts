import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { withApiAuth } from "@/lib/dal";
import { prisma } from "@/lib/db";
import { toAdminProductDto } from "@/lib/products";
import { updateProductSchema } from "@/lib/validation/product";

function parseProductId(rawId: string): bigint | null {
  if (!/^\d+$/.test(rawId)) return null;
  try {
    const id = BigInt(rawId);
    return id > BigInt(0) ? id : null;
  } catch {
    return null;
  }
}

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

const patchStatusSchema = z.object({
  isActive: z.boolean({ message: "Status aktif tidak valid." }),
});

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PUT(request: Request, context: RouteContext) {
  return withApiAuth(request, ["admin"], async () => {
    const { id: rawId } = await context.params;
    const productId = parseProductId(rawId);
    if (!productId) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "ID produk tidak valid." } },
        { status: 400 },
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Format permintaan tidak valid." } },
        { status: 400 },
      );
    }

    const parsed = updateProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Data produk tidak valid.",
            fieldErrors: formatFieldErrors(parsed.error.issues),
          },
        },
        { status: 400 },
      );
    }

    const data = parsed.data;

    try {
      const updated = await prisma.products.update({
        where: { id: productId },
        data: {
          name: data.name,
          category: data.category,
          description: data.description,
          price_per_kg: new Prisma.Decimal(data.pricePerKg),
          cost_per_kg: new Prisma.Decimal(data.costPerKg),
          photo_url: data.photoUrl,
          ...(data.isActive !== undefined ? { is_active: data.isActive } : {}),
        },
        include: {
          stocks: { select: { qty_kg: true } },
          _count: { select: { transaction_items: true } },
        },
      });

      return NextResponse.json({ item: toAdminProductDto(updated) }, { status: 200 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2002") {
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
        if (error.code === "P2025") {
          return NextResponse.json(
            { error: { code: "NOT_FOUND", message: "Produk tidak ditemukan." } },
            { status: 404 },
          );
        }
      }
      throw error;
    }
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  return withApiAuth(request, ["admin"], async () => {
    const { id: rawId } = await context.params;
    const productId = parseProductId(rawId);
    if (!productId) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "ID produk tidak valid." } },
        { status: 400 },
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Format permintaan tidak valid." } },
        { status: 400 },
      );
    }

    const parsed = patchStatusSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Status produk tidak valid.",
          },
        },
        { status: 400 },
      );
    }

    try {
      const updated = await prisma.products.update({
        where: { id: productId },
        data: { is_active: parsed.data.isActive },
        include: {
          stocks: { select: { qty_kg: true } },
          _count: { select: { transaction_items: true } },
        },
      });
      return NextResponse.json({ item: toAdminProductDto(updated) }, { status: 200 });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2025"
      ) {
        return NextResponse.json(
          { error: { code: "NOT_FOUND", message: "Produk tidak ditemukan." } },
          { status: 404 },
        );
      }
      throw error;
    }
  });
}

export async function DELETE(request: Request, context: RouteContext) {
  return withApiAuth(request, ["admin"], async () => {
    const { id: rawId } = await context.params;
    const productId = parseProductId(rawId);
    if (!productId) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "ID produk tidak valid." } },
        { status: 400 },
      );
    }

    const existing = await prisma.products.findUnique({
      where: { id: productId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Produk tidak ditemukan." } },
        { status: 404 },
      );
    }

    const url = new URL(request.url);
    const mode = url.searchParams.get("mode");
    const txCount = await prisma.transaction_items.count({
      where: { product_id: productId },
    });

    if (mode === "deactivate" || txCount > 0) {
      const updated = await prisma.products.update({
        where: { id: productId },
        data: { is_active: false },
        include: {
          stocks: { select: { qty_kg: true } },
          _count: { select: { transaction_items: true } },
        },
      });
      return NextResponse.json(
        {
          action: "deactivated",
          message:
            txCount > 0 && mode !== "deactivate"
              ? "Produk memiliki riwayat transaksi sehingga dinonaktifkan."
              : "Produk berhasil dinonaktifkan.",
          item: toAdminProductDto(updated),
        },
        { status: 200 },
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.stock_movements.deleteMany({
        where: { product_id: productId },
      });
      await tx.products.delete({
        where: { id: productId },
      });
    });

    return NextResponse.json(
      {
        action: "deleted",
        message: "Produk berhasil dihapus.",
        id: productId.toString(),
      },
      { status: 200 },
    );
  });
}
