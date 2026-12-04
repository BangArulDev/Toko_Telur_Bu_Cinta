import { NextResponse } from "next/server";
import {
  getAdminStoreSettings,
  saveAdminStoreSettings,
} from "@/lib/admin-settings";
import { withApiAuth } from "@/lib/dal";
import { adminSettingsSchema } from "@/lib/validation/admin-order";
import { formatZodFieldErrors } from "@/lib/validation/stock";

export async function GET(request: Request) {
  return withApiAuth(request, ["admin"], async () => {
    const settings = await getAdminStoreSettings();
    return NextResponse.json({ settings });
  });
}

export async function PUT(request: Request) {
  return withApiAuth(request, ["admin"], async (user) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Format permintaan tidak valid." } },
        { status: 400 },
      );
    }

    const parsed = adminSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message:
              parsed.error.issues[0]?.message ??
              "Data pengaturan toko belum valid.",
            fieldErrors: formatZodFieldErrors(parsed.error.issues),
          },
        },
        { status: 400 },
      );
    }

    const settings = await saveAdminStoreSettings({
      input: parsed.data,
      actorUserId: user.id,
    });

    return NextResponse.json({ settings });
  });
}
