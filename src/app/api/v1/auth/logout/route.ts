import { NextResponse } from "next/server";
import {
  buildClearSessionCookieOptions,
  isSecureRequest,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { enforceSameOrigin } from "@/lib/dal";

export async function POST(request: Request) {
  const originError = enforceSameOrigin(request);
  if (originError) return originError;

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
