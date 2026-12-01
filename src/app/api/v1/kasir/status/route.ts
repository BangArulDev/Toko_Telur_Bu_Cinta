import { NextResponse } from "next/server";
import { withApiAuth } from "@/lib/dal";

export async function GET(request: Request) {
  return withApiAuth(request, ["cashier", "admin"], async (user) => {
    return NextResponse.json({ ok: true, role: user.role }, { status: 200 });
  });
}
