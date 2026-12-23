import { NextResponse } from "next/server";
import { withApiAuth } from "@/lib/dal";
import { changePasswordSchema, changeStaffPassword } from "@/lib/staff";

const ERROR_STATUS = { not_found: 404, forbidden: 403, wrong_password: 400 } as const;

export async function POST(request: Request) {
  return withApiAuth(request, ["admin"], async (user) => {
    const parsed = changePasswordSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Data belum valid.",
          },
        },
        { status: 400 },
      );
    }

    const result = await changeStaffPassword({
      actorUserId: user.id,
      targetUserId: parsed.data.userId,
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.newPassword,
    });
    if (result.kind !== "ok") {
      return NextResponse.json(
        { error: { code: result.kind.toUpperCase(), message: result.message } },
        { status: ERROR_STATUS[result.kind] },
      );
    }
    return NextResponse.json({ ok: true });
  });
}
