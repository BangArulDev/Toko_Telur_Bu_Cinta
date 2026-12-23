import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import {
  type AuthenticatedStaffUser,
  buildSessionCookieOptions,
  FORBIDDEN_MESSAGE,
  getPasswordVersion,
  getSessionTtlSeconds,
  isSameOriginRequest,
  isSecureRequest,
  isStaffRole,
  parseCookieValue,
  SESSION_COOKIE_NAME,
  type SessionPayload,
  signSessionToken,
  type StaffRole,
  UNAUTHENTICATED_MESSAGE,
  verifySessionToken,
} from "./auth";
import { prisma } from "./db";

type LoadedStaff = { user: AuthenticatedStaffUser; pv: string };

async function loadActiveStaff(session: SessionPayload): Promise<LoadedStaff | null> {
  const user = await prisma.users.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      name: true,
      username: true,
      role: true,
      is_active: true,
      password_hash: true,
    },
  });
  if (!user || !user.is_active || !isStaffRole(user.role)) {
    return null;
  }
  const pv = getPasswordVersion(user.password_hash);
  if (session.pv !== undefined && session.pv !== pv) {
    return null;
  }
  return {
    user: {
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role,
    },
    pv,
  };
}

export const getVerifiedStaffSession = cache(async (): Promise<AuthenticatedStaffUser | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);
  if (!session) return null;
  return (await loadActiveStaff(session))?.user ?? null;
});

export async function requirePageRole(allowedRoles: StaffRole[]): Promise<
  | { authorized: true; user: AuthenticatedStaffUser }
  | { authorized: false; user: AuthenticatedStaffUser }
> {
  const user = await getVerifiedStaffSession();
  if (!user) {
    redirect("/login");
  }
  if (!allowedRoles.includes(user.role)) {
    return { authorized: false, user };
  }
  return { authorized: true, user };
}

export type ApiAuthResult =
  | { ok: true; user: AuthenticatedStaffUser; pv: string }
  | { ok: false; response: NextResponse };

export async function authorizeApiRequest(
  request: Request,
  allowedRoles: StaffRole[],
): Promise<ApiAuthResult> {
  const token = parseCookieValue(request.headers.get("cookie"), SESSION_COOKIE_NAME);
  const session = await verifySessionToken(token);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: { code: "UNAUTHENTICATED", message: UNAUTHENTICATED_MESSAGE } },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  const loaded = await loadActiveStaff(session);
  if (!loaded) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: { code: "UNAUTHENTICATED", message: UNAUTHENTICATED_MESSAGE } },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  const { user, pv } = loaded;
  if (!allowedRoles.includes(user.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: { code: "FORBIDDEN", message: FORBIDDEN_MESSAGE } },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  return { ok: true, user, pv };
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function enforceSameOrigin(request: Request): NextResponse | null {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) {
    return null;
  }
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN_ORIGIN", message: "Asal permintaan tidak diizinkan." } },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }
  return null;
}

export async function withApiAuth(
  request: Request,
  allowedRoles: StaffRole[],
  handler: (user: AuthenticatedStaffUser) => Promise<NextResponse>,
  options?: { refreshSession?: boolean },
): Promise<NextResponse> {
  const originError = enforceSameOrigin(request);
  if (originError) return originError;

  const auth = await authorizeApiRequest(request, allowedRoles);
  if (!auth.ok) return auth.response;

  const response = await handler(auth.user);
  response.headers.set("Cache-Control", "no-store");

  if (response.ok && options?.refreshSession !== false) {
    const refreshedToken = await signSessionToken({
      id: auth.user.id,
      role: auth.user.role,
      pv: auth.pv,
    });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      refreshedToken,
      buildSessionCookieOptions({
        secure: isSecureRequest(request),
        maxAgeSeconds: getSessionTtlSeconds(),
      }),
    );
  }

  return response;
}
