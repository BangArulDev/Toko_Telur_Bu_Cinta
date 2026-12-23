import { NextResponse } from "next/server";
import { withApiAuth } from "@/lib/dal";
import { createPosTransaction } from "@/lib/pos";
import { createPosTransactionSchema } from "@/lib/validation/pos";
import { formatZodFieldErrors } from "@/lib/validation/stock";

export async function POST(request: Request) {
  return withApiAuth(request, ["cashier", "admin"], async (user) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Format permintaan tidak valid." } },
        { status: 400 },
      );
    }

    const parsed = createPosTransactionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Data transaksi kasir tidak valid.",
            fieldErrors: formatZodFieldErrors(parsed.error.issues),
          },
        },
        { status: 400 },
      );
    }

    const result = await createPosTransaction({
      items: parsed.data.items.map((item) => ({
        productId: BigInt(item.productId),
        qtyKg: item.qtyKg,
      })),
      paidAmount: parsed.data.paidAmount,
      cashierUserId: user.id,
      requestId: parsed.data.requestId,
    });

    if (result.kind === "not_found") {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: result.message } },
        { status: 404 },
      );
    }

    if (result.kind === "inactive_product") {
      return NextResponse.json(
        { error: { code: "PRODUCT_INACTIVE", message: result.message } },
        { status: 409 },
      );
    }

    if (result.kind === "insufficient_stock") {
      return NextResponse.json(
        { error: { code: "INSUFFICIENT_STOCK", message: result.message } },
        { status: 409 },
      );
    }

    if (result.kind === "insufficient_payment") {
      return NextResponse.json(
        {
          error: {
            code: "INSUFFICIENT_PAYMENT",
            message: result.message,
            fieldErrors: { paidAmount: result.message },
          },
        },
        { status: 400 },
      );
    }

    return NextResponse.json({ transaction: result.summary }, { status: 201 });
  });
}
