import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { withApiAuth } from "@/lib/dal";
import { prisma } from "@/lib/db";
import {
  ADMIN_PRODUCT_INCLUDE,
  deleteOrDeactivateProduct,
  toAdminProductDto,
} from "@/lib/products";
import {
  quickPriceSchema,
  updateProductSchema,
} from "@/lib/validation/product";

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

const patchProductSchema = z.union([patchStatusSchema, quickPriceSchema]);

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
      if (data.photoUrl === null) {
        await prisma.product_photos.deleteMany({ where: { product_id: productId } });
      }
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
        include: ADMIN_PRODUCT_INCLUDE,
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

    const isQuickPricePayload =
      typeof body === "object" &&
      body !== null &&
      !Array.isArray(body) &&
      ("pricePerKg" in body || "costPerKg" in body);

    if (isQuickPricePayload) {
      const parsedPrices = quickPriceSchema.safeParse(body);
      if (!parsedPrices.success) {
        return NextResponse.json(
          {
            error: {
              code: "VALIDATION_ERROR",
              message:
                parsedPrices.error.issues[0]?.message ??
                "Harga jual atau harga pokok tidak valid.",
              fieldErrors: formatFieldErrors(parsedPrices.error.issues),
            },
          },
          { status: 400 },
        );
      }

      try {
        const updated = await prisma.products.update({
          where: { id: productId },
          data: {
            price_per_kg: new Prisma.Decimal(parsedPrices.data.pricePerKg),
            cost_per_kg: new Prisma.Decimal(parsedPrices.data.costPerKg),
          },
          include: ADMIN_PRODUCT_INCLUDE,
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
    }

    const parsed = patchProductSchema.safeParse(body);
    if (!parsed.success || !("isActive" in parsed.data)) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message:
              (!parsed.success && parsed.error.issues[0]?.message) ||
              "Status produk tidak valid.",
          },
        },
        { status: 400 },
      );
    }

    try {
      const updated = await prisma.products.update({
        where: { id: productId },
        data: { is_active: parsed.data.isActive },
        include: ADMIN_PRODUCT_INCLUDE,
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

    const url = new URL(request.url);
    const mode = url.searchParams.get("mode");
    const result = await deleteOrDeactivateProduct(productId, { mode });

    if (result.kind === "not_found") {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Produk tidak ditemukan." } },
        { status: 404 },
      );
    }

    if (result.kind === "deactivated") {
      return NextResponse.json(
        {
          action: "deactivated",
          message: result.message,
          item: result.item,
        },
        { status: 200 },
      );
    }

    return NextResponse.json(
      {
        action: "deleted",
        message: result.message,
        id: result.id,
      },
      { status: 200 },
    );
  });
}
