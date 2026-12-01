import { NextResponse } from "next/server";
import { withApiAuth } from "@/lib/dal";
import { applyStockMutation } from "@/lib/stocks";
import {
  adjustmentSchema,
  formatZodFieldErrors,
  parsePositiveBigIntId,
} from "@/lib/validation/stock";

type RouteContext = {
  params: Promise<{ productId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  return withApiAuth(request, ["admin"], async (user) => {
    const { productId: rawId } = await context.params;
    const productId = parsePositiveBigIntId(rawId);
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

    const parsed = adjustmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Data koreksi stok tidak valid.",
            fieldErrors: formatZodFieldErrors(parsed.error.issues),
          },
        },
        { status: 400 },
      );
    }

    const result = await applyStockMutation({
      productId,
      type: "adjustment",
      deltaKg: parsed.data.deltaKg,
      reason: parsed.data.reason,
      actorUserId: user.id,
    });

    if (result.kind === "not_found") {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Produk tidak ditemukan." } },
        { status: 404 },
      );
    }

    if (result.kind === "insufficient_stock") {
      return NextResponse.json(
        {
          error: {
            code: "INSUFFICIENT_STOCK",
            message: result.message,
            fieldErrors: { deltaKg: result.message },
          },
        },
        { status: 409 },
      );
    }

    return NextResponse.json(
      {
        item: result.item,
        movement: result.movement,
      },
      { status: 200 },
    );
  });
}
