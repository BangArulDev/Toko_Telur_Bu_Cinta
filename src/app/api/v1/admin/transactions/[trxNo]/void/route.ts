import { NextResponse } from "next/server";
import { withApiAuth } from "@/lib/dal";
import { voidPosTransaction, voidPosTransactionSchema } from "@/lib/pos-void";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ trxNo: string }> },
) {
  return withApiAuth(request, ["admin"], async (user) => {
    const parsed = voidPosTransactionSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message:
              parsed.error.issues[0]?.message ?? "Alasan pembatalan wajib diisi.",
          },
        },
        { status: 400 },
      );
    }

    const { trxNo } = await params;
    const result = await voidPosTransaction({
      trxNo,
      reason: parsed.data.reason,
      actorUserId: user.id,
    });
    if (result.kind !== "ok") {
      return NextResponse.json(
        { error: { code: result.kind.toUpperCase(), message: result.message } },
        { status: result.kind === "not_found" ? 404 : 409 },
      );
    }
    return NextResponse.json({ ok: true });
  });
}
