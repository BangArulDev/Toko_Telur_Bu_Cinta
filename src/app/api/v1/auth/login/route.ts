import { NextResponse } from "next/server";
import {
  authenticateStaffUser,
  buildSessionCookieOptions,
  getPasswordVersion,
  getSessionTtlSeconds,
  isSecureRequest,
  SESSION_COOKIE_NAME,
  signSessionToken,
  type StoredUserRecord,
} from "@/lib/auth";
import { enforceSameOrigin } from "@/lib/dal";
import { prisma } from "@/lib/db";
import {
  isLoginLocked,
  LOGIN_LOCK_MINUTES,
  recordFailedLogin,
} from "@/lib/login-lock";
import { getClientIp, isRateLimited } from "@/lib/rate-limit";

const MAX_LOGINS_PER_MINUTE = 10;

function lockedResponse() {
  return NextResponse.json(
    {
      error: {
        code: "ACCOUNT_LOCKED",
        message: `Terlalu banyak percobaan masuk. Coba lagi dalam ${LOGIN_LOCK_MINUTES} menit atau minta admin mengganti kata sandi.`,
      },
    },
    { status: 429, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const originError = enforceSameOrigin(request);
  if (originError) return originError;

  if (isRateLimited(`login:${getClientIp(request)}`, MAX_LOGINS_PER_MINUTE, 60_000)) {
    return NextResponse.json(
      {
        error: {
          code: "TOO_MANY_REQUESTS",
          message: "Terlalu banyak percobaan masuk. Silakan coba lagi satu menit lagi.",
        },
      },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Format permintaan tidak valid" } },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  let foundUser: StoredUserRecord | null = null;
  const result = await authenticateStaffUser(body, async (username) => {
    foundUser = await prisma.users.findUnique({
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
    return foundUser;
  });
  const user = foundUser as StoredUserRecord | null;

  // Diperiksa sebelum hasil kata sandi dipakai, jadi akun terkunci tetap ditolak
  // meskipun kata sandinya benar
  if (user && (await isLoginLocked(user.id))) {
    return lockedResponse();
  }

  if (!result.ok) {
    if (user?.is_active && result.code === "INVALID_CREDENTIALS") {
      await recordFailedLogin(user);
    }
    return NextResponse.json(
      { error: { code: result.code, message: result.message } },
      { status: result.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  await prisma.users.update({
    where: { id: result.user.id },
    data: {
      last_login_at: new Date(),
      failed_login_count: 0,
      locked_until: null,
    },
  });

  const token = await signSessionToken({
    id: result.user.id,
    role: result.user.role,
    pv: user ? getPasswordVersion(user.password_hash) : undefined,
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
