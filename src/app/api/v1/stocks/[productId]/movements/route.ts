import { NextResponse } from "next/server";
import { withApiAuth } from "@/lib/dal";
import { listProductStockMovements } from "@/lib/stocks";
import { parsePositiveBigIntId } from "@/lib/validation/stock";

type RouteContext = {
  params: Promise<{ productId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return withApiAuth(request, ["admin"], async () => {
    const { productId: rawId } = await context.params;
    const productId = parsePositiveBigIntId(rawId);
    if (!productId) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "ID produk tidak valid." } },
        { status: 400 },
      );
    }

    const result = await listProductStockMovements(productId);
    if (result.kind === "not_found") {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Produk tidak ditemukan." } },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        product: result.product,
        items: result.items,
        total: result.items.length,
      },
      { status: 200 },
    );
  });
}
