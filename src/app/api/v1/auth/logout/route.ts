import { NextResponse } from "next/server";
import {
  buildClearSessionCookieOptions,
  isSecureRequest,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";

export async function POST(request: Request) {
  const response = NextResponse.json(
    { ok: true },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );

  response.cookies.set(
    SESSION_COOKIE_NAME,
    "",
    buildClearSessionCookieOptions(isSecureRequest(request)),
  );

  return response;
}
