import { NextResponse } from "next/server";
import { getAdminOnlineOrderById } from "@/lib/admin-orders";
import { withApiAuth } from "@/lib/dal";
import { parsePositiveBigIntId } from "@/lib/validation/stock";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return withApiAuth(request, ["admin"], async () => {
    const { id: rawId } = await context.params;
    const orderId = parsePositiveBigIntId(rawId);
    if (!orderId) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "ID pesanan tidak valid." } },
        { status: 400 },
      );
    }

    const order = await getAdminOnlineOrderById(orderId);
    if (!order) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Pesanan tidak ditemukan." } },
        { status: 404 },
      );
    }

    return NextResponse.json({ order });
  });
}
