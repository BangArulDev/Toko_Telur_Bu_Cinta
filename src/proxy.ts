import { NextResponse, type NextRequest } from "next/server";
import {
  buildSessionCookieOptions,
  getSessionTtlSeconds,
  isSecureRequest,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
} from "@/lib/auth";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isStaffPage =
    pathname === "/kasir" ||
    pathname.startsWith("/kasir/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/");

  if (!isStaffPage) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (!session) {
    const response = NextResponse.redirect(new URL("/login", request.url));
    response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
    return response;
  }

  const response = NextResponse.next();
  response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  response.headers.set("Pragma", "no-cache");

  const refreshedToken = await signSessionToken({
    id: session.id,
    role: session.role,
    pv: session.pv,
  });
  response.cookies.set(
    SESSION_COOKIE_NAME,
    refreshedToken,
    buildSessionCookieOptions({
      secure: isSecureRequest(request),
      maxAgeSeconds: getSessionTtlSeconds(),
    }),
  );

  return response;
}

export const config = {
  matcher: ["/kasir", "/kasir/:path*", "/admin", "/admin/:path*"],
};
