import { NextResponse } from "next/server";
import {
  authenticateStaffUser,
  buildSessionCookieOptions,
  getSessionTtlSeconds,
  isSecureRequest,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import { enforceSameOrigin } from "@/lib/dal";
import { prisma } from "@/lib/db";

export async function POST(request: Request) {
  const originError = enforceSameOrigin(request);
  if (originError) return originError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Format permintaan tidak valid" } },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const result = await authenticateStaffUser(body, async (username) => {
    return prisma.users.findUnique({
      where: { username },
      select: {
        id: true,
        name: true,
        username: true,
        password_hash: true,
        role: true,
        is_active: true,
      },
    });
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: { code: result.code, message: result.message } },
      { status: result.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  await prisma.users.update({
    where: { id: result.user.id },
    data: { last_login_at: new Date() },
  });

  const token = await signSessionToken({
    id: result.user.id,
    role: result.user.role,
  });

  const response = NextResponse.json(
    {
      user: result.user,
      redirectTo: result.redirectTo,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );

  response.cookies.set(
    SESSION_COOKIE_NAME,
    token,
    buildSessionCookieOptions({
      secure: isSecureRequest(request),
      maxAgeSeconds: getSessionTtlSeconds(),
    }),
  );

  return response;
}
