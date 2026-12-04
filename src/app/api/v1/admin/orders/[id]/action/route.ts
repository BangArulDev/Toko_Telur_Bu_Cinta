import { NextResponse } from "next/server";
import { applyAdminOrderAction } from "@/lib/admin-orders";
import { withApiAuth } from "@/lib/dal";
import { adminOrderActionSchema } from "@/lib/validation/admin-order";
import {
  formatZodFieldErrors,
  parsePositiveBigIntId,
} from "@/lib/validation/stock";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return withApiAuth(request, ["admin"], async (user) => {
    const { id: rawId } = await context.params;
    const orderId = parsePositiveBigIntId(rawId);
    if (!orderId) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "ID pesanan tidak valid." } },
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

    const parsed = adminOrderActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Data aksi pesanan tidak valid.",
            fieldErrors: formatZodFieldErrors(parsed.error.issues),
          },
        },
        { status: 400 },
      );
    }

    const result = await applyAdminOrderAction({
      orderId,
      action: parsed.data.action,
      reason: parsed.data.reason,
      actorUserId: user.id,
    });

    if (result.kind === "not_found") {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: result.message } },
        { status: 404 },
      );
    }

    if (result.kind === "invalid_transition") {
      return NextResponse.json(
        { error: { code: "INVALID_ORDER_TRANSITION", message: result.message } },
        { status: 409 },
      );
    }

    return NextResponse.json({ order: result.order });
  });
}
