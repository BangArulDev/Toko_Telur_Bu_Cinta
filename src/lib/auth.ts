import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { getServerEnv } from "./env";

export const SESSION_COOKIE_NAME = "egg_store_session";
export const LOGIN_ERROR_MESSAGE = "Nama pengguna atau kata sandi salah";
export const UNAUTHENTICATED_MESSAGE = "Silakan masuk terlebih dahulu";
export const FORBIDDEN_MESSAGE = "Tidak punya akses";

const BCRYPT_COST = 12;

export type StaffRole = "admin" | "cashier";

export type SessionPayload = {
  id: string;
  role: StaffRole;
  /** Sidik kata sandi: sesi lama gugur begitu kata sandi diganti. */
  pv?: string;
};

export type AuthenticatedStaffUser = {
  id: string;
  name: string;
  username: string;
  role: StaffRole;
};

export type StoredUserRecord = {
  id: string;
  name: string;
  username: string;
  password_hash: string;
  role: string;
  is_active: boolean;
};

export const loginSchema = z.object({
  username: z.string().trim().min(1, "Nama pengguna wajib diisi"),
  password: z.string().min(1, "Kata sandi wajib diisi"),
});

export function isStaffRole(value: unknown): value is StaffRole {
  return value === "admin" || value === "cashier";
}

export function getSessionTtlSeconds(ttlMinutesOverride?: number): number {
  const minutes = ttlMinutesOverride ?? getServerEnv().SESSION_TTL_MINUTES;
  return Math.max(1, Math.round(minutes * 60));
}

function encodeSecret(secretOverride?: string): Uint8Array {
  const secret = secretOverride ?? getServerEnv().SESSION_SECRET;
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(
  payload: SessionPayload,
  options?: { secret?: string; ttlMinutes?: number; nowMs?: number },
): Promise<string> {
  const nowSeconds = Math.floor((options?.nowMs ?? Date.now()) / 1000);
  const ttlSeconds = getSessionTtlSeconds(options?.ttlMinutes);

  return new SignJWT({ id: payload.id, role: payload.role, pv: payload.pv })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(nowSeconds)
    .setExpirationTime(nowSeconds + ttlSeconds)
    .sign(encodeSecret(options?.secret));
}

export async function verifySessionToken(
  token: string | undefined,
  options?: { secret?: string; currentDate?: Date },
): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, encodeSecret(options?.secret), {
      algorithms: ["HS256"],
      currentDate: options?.currentDate,
    });
    if (typeof payload.id !== "string" || !payload.id || !isStaffRole(payload.role)) {
      return null;
    }
    return typeof payload.pv === "string"
      ? { id: payload.id, role: payload.role, pv: payload.pv }
      : { id: payload.id, role: payload.role };
  } catch {
    return null;
  }
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export function getPasswordVersion(passwordHash: string): string {
  return createHash("sha256").update(passwordHash).digest("base64url").slice(0, 16);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  if (!passwordHash) return false;
  return bcrypt.compare(password, passwordHash);
}

export function isSecureRequest(request: Request): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwardedProto) {
    return forwardedProto === "https";
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

export function getExpectedAppOrigin(request: Request): string | null {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();

  let requestUrl: URL | null = null;
  try {
    requestUrl = new URL(request.url);
  } catch {
    requestUrl = null;
  }

  if (host) {
    const protocol = forwardedProto
      ? forwardedProto.endsWith(":")
        ? forwardedProto
        : `${forwardedProto}:`
      : (requestUrl?.protocol ?? "https:");
    try {
      const origin = new URL(`${protocol}//${host}`).origin;
      return origin !== "null" ? origin : null;
    } catch {
      return null;
    }
  }

  if (requestUrl && requestUrl.origin !== "null") {
    return requestUrl.origin;
  }
  return null;
}

export function isSameOriginRequest(request: Request): boolean {
  const originHeader = request.headers.get("origin");
  if (originHeader === null) {
    return true;
  }
  const trimmedOrigin = originHeader.trim();
  if (!trimmedOrigin) {
    return false;
  }

  let parsedOrigin: string;
  try {
    parsedOrigin = new URL(trimmedOrigin).origin;
  } catch {
    return false;
  }
  if (!parsedOrigin || parsedOrigin === "null") {
    return false;
  }

  const expectedOrigin = getExpectedAppOrigin(request);
  if (!expectedOrigin) {
    return false;
  }

  return parsedOrigin === expectedOrigin;
}

export function buildSessionCookieOptions(options: { secure: boolean; maxAgeSeconds: number }) {
  return {
    httpOnly: true,
    secure: options.secure,
    sameSite: "lax" as const,
    path: "/",
    maxAge: options.maxAgeSeconds,
  };
}

export function buildClearSessionCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  };
}

export function parseCookieValue(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) {
      const rawValue = rest.join("=");
      try {
        return decodeURIComponent(rawValue);
      } catch {
        return rawValue;
      }
    }
  }
  return undefined;
}

export function canAccessRoute(role: StaffRole, pathname: string): boolean {
  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/api/v1/admin" ||
    pathname.startsWith("/api/v1/admin/") ||
    pathname === "/api/v1/products" ||
    pathname.startsWith("/api/v1/products/") ||
    pathname === "/api/v1/stocks" ||
    pathname.startsWith("/api/v1/stocks/") ||
    pathname === "/api/v1/reports" ||
    pathname.startsWith("/api/v1/reports/")
  ) {
    return role === "admin";
  }
  if (
    pathname === "/kasir" ||
    pathname.startsWith("/kasir/") ||
    pathname === "/api/v1/kasir" ||
    pathname.startsWith("/api/v1/kasir/") ||
    pathname === "/api/v1/pos" ||
    pathname.startsWith("/api/v1/pos/")
  ) {
    return role === "admin" || role === "cashier";
  }
  return true;
}

export function getDefaultRedirectForRole(role: StaffRole): "/admin" | "/kasir" {
  return role === "admin" ? "/admin" : "/kasir";
}

export type AuthAttemptResult =
  | {
      ok: true;
      user: AuthenticatedStaffUser;
      redirectTo: "/admin" | "/kasir";
    }
  | {
      ok: false;
      status: 400 | 401;
      code: "VALIDATION_ERROR" | "INVALID_CREDENTIALS";
      message: string;
    };

export async function authenticateStaffUser(
  input: unknown,
  findUserByUsername: (username: string) => Promise<StoredUserRecord | null>,
): Promise<AuthAttemptResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Nama pengguna dan kata sandi wajib diisi",
    };
  }

  const user = await findUserByUsername(parsed.data.username);
  if (!user || !user.is_active || !isStaffRole(user.role)) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_CREDENTIALS",
      message: LOGIN_ERROR_MESSAGE,
    };
  }

  const passwordValid = await verifyPassword(parsed.data.password, user.password_hash);
  if (!passwordValid) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_CREDENTIALS",
      message: LOGIN_ERROR_MESSAGE,
    };
  }

  return {
    ok: true,
    user: {
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role,
    },
    redirectTo: getDefaultRedirectForRole(user.role),
  };
}
