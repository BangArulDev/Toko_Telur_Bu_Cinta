import { NextResponse } from "next/server";
import { withApiAuth } from "@/lib/dal";
import { setStockToTarget } from "@/lib/stocks";
import {
  formatZodFieldErrors,
  parsePositiveBigIntId,
  setStockSchema,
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

    const parsed = setStockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message:
              parsed.error.issues[0]?.message ??
              "Data pengaturan stok tidak valid.",
            fieldErrors: formatZodFieldErrors(parsed.error.issues),
          },
        },
        { status: 400 },
      );
    }

    const result = await setStockToTarget({
      productId,
      targetQtyKg: parsed.data.targetQtyKg,
      reason: parsed.data.reason,
      actorUserId: user.id,
    });

    if (result.kind === "not_found") {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Produk tidak ditemukan." } },
        { status: 404 },
      );
    }

    if (result.kind === "no_change") {
      return NextResponse.json(
        {
          error: {
            code: "NO_STOCK_CHANGE",
            message: result.message,
            fieldErrors: { targetQtyKg: result.message },
          },
        },
        { status: 400 },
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
