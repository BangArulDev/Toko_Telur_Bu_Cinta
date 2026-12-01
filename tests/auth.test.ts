import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { NextRequest } from "next/server";
import {
  authenticateStaffUser,
  buildClearSessionCookieOptions,
  buildSessionCookieOptions,
  canAccessRoute,
  hashPassword,
  LOGIN_ERROR_MESSAGE,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
} from "../src/lib/auth";
import { proxy } from "../src/proxy";

const TEST_SECRET = "test-session-secret-at-least-32-chars-long";

test("login gagal mengembalikan pesan seragam untuk username salah, sandi salah, dan akun nonaktif", async () => {
  const validHash = await hashPassword("rahasia123");
  const users = new Map([
    [
      "admin",
      {
        id: "00000000-0000-4000-8000-000000000001",
        name: "Bu Cinta",
        username: "admin",
        password_hash: validHash,
        role: "admin",
        is_active: true,
      },
    ],
    [
      "kasir_nonaktif",
      {
        id: "00000000-0000-4000-8000-000000000002",
        name: "Kasir Nonaktif",
        username: "kasir_nonaktif",
        password_hash: validHash,
        role: "cashier",
        is_active: false,
      },
    ],
  ]);

  const findUser = async (username: string) => users.get(username) ?? null;

  const wrongUser = await authenticateStaffUser(
    { username: "tidak_ada", password: "rahasia123" },
    findUser,
  );
  const wrongPass = await authenticateStaffUser(
    { username: "admin", password: "salah_password" },
    findUser,
  );
  const inactiveUser = await authenticateStaffUser(
    { username: "kasir_nonaktif", password: "rahasia123" },
    findUser,
  );

  assert.equal(wrongUser.ok, false);
  assert.equal(wrongPass.ok, false);
  assert.equal(inactiveUser.ok, false);

  if (!wrongUser.ok && !wrongPass.ok && !inactiveUser.ok) {
    assert.equal(wrongUser.status, 401);
    assert.equal(wrongPass.status, 401);
    assert.equal(inactiveUser.status, 401);
    assert.equal(wrongUser.message, LOGIN_ERROR_MESSAGE);
    assert.equal(wrongPass.message, LOGIN_ERROR_MESSAGE);
    assert.equal(inactiveUser.message, LOGIN_ERROR_MESSAGE);
    assert.equal(wrongUser.message, "Nama pengguna atau kata sandi salah");
  }
});

test("login valid mengarahkan admin ke /admin dan cashier ke /kasir", async () => {
  const adminHash = await hashPassword("adminpass123");
  const cashierHash = await hashPassword("kasirpass123");

  const users = new Map([
    [
      "admin1",
      {
        id: "00000000-0000-4000-8000-000000000010",
        name: "Admin",
        username: "admin1",
        password_hash: adminHash,
        role: "admin",
        is_active: true,
      },
    ],
    [
      "kasir1",
      {
        id: "00000000-0000-4000-8000-000000000011",
        name: "Kasir",
        username: "kasir1",
        password_hash: cashierHash,
        role: "cashier",
        is_active: true,
      },
    ],
  ]);

  const findUser = async (username: string) => users.get(username) ?? null;

  const adminResult = await authenticateStaffUser(
    { username: "admin1", password: "adminpass123" },
    findUser,
  );
  assert.equal(adminResult.ok, true);
  if (adminResult.ok) {
    assert.equal(adminResult.user.role, "admin");
    assert.equal(adminResult.redirectTo, "/admin");
  }

  const cashierResult = await authenticateStaffUser(
    { username: "kasir1", password: "kasirpass123" },
    findUser,
  );
  assert.equal(cashierResult.ok, true);
  if (cashierResult.ok) {
    assert.equal(cashierResult.user.role, "cashier");
    assert.equal(cashierResult.redirectTo, "/kasir");
  }
});

test("pengecekan peran rute untuk /kasir, /admin, dan /api/v1/admin", () => {
  assert.equal(canAccessRoute("cashier", "/kasir"), true);
  assert.equal(canAccessRoute("admin", "/kasir"), true);
  assert.equal(canAccessRoute("cashier", "/admin"), false);
  assert.equal(canAccessRoute("cashier", "/admin/produk"), false);
  assert.equal(canAccessRoute("cashier", "/api/v1/admin/status"), false);
  assert.equal(canAccessRoute("admin", "/admin"), true);
  assert.equal(canAccessRoute("admin", "/api/v1/admin/status"), true);
});

test("JWT sesi berisi id dan role serta kedaluwarsa setelah TTL tidak aktif", async () => {
  const startMs = 1_700_000_000_000;
  const token = await signSessionToken(
    { id: "00000000-0000-4000-8000-000000000099", role: "cashier" },
    { secret: TEST_SECRET, ttlMinutes: 60, nowMs: startMs },
  );

  const validBeforeExpiry = await verifySessionToken(token, {
    secret: TEST_SECRET,
    currentDate: new Date(startMs + 59 * 60 * 1000),
  });
  assert.deepEqual(validBeforeExpiry, {
    id: "00000000-0000-4000-8000-000000000099",
    role: "cashier",
  });

  const expiredAfter60Min = await verifySessionToken(token, {
    secret: TEST_SECRET,
    currentDate: new Date(startMs + 61 * 60 * 1000),
  });
  assert.equal(expiredAfter60Min, null);
});

test("opsi cookie sesi menetapkan httpOnly, secure, sameSite lax, dan clear logout", () => {
  const setOpts = buildSessionCookieOptions({ secure: true, maxAgeSeconds: 3600 });
  assert.equal(setOpts.httpOnly, true);
  assert.equal(setOpts.secure, true);
  assert.equal(setOpts.sameSite, "lax");
  assert.equal(setOpts.path, "/");
  assert.equal(setOpts.maxAge, 3600);

  const clearOpts = buildClearSessionCookieOptions(true);
  assert.equal(clearOpts.httpOnly, true);
  assert.equal(clearOpts.secure, true);
  assert.equal(clearOpts.sameSite, "lax");
  assert.equal(clearOpts.maxAge, 0);
});

test("proxy mengarahkan pengunjung tanpa sesi ke /login dan memperbarui cookie sesi aktif", async () => {
  process.env.DATABASE_URL ??= "postgresql://user:pass@localhost:5432/db";
  process.env.SESSION_SECRET ??= TEST_SECRET;

  const anonKasirReq = new NextRequest("https://example.com/kasir");
  const anonKasirRes = await proxy(anonKasirReq);
  assert.equal(anonKasirRes.status, 307);
  assert.equal(new URL(anonKasirRes.headers.get("location")!).pathname, "/login");

  const anonAdminReq = new NextRequest("https://example.com/admin");
  const anonAdminRes = await proxy(anonAdminReq);
  assert.equal(anonAdminRes.status, 307);
  assert.equal(new URL(anonAdminRes.headers.get("location")!).pathname, "/login");

  const token = await signSessionToken({
    id: "00000000-0000-4000-8000-000000000022",
    role: "cashier",
  });
  const authedReq = new NextRequest("https://example.com/kasir", {
    headers: {
      cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    },
  });
  const authedRes = await proxy(authedReq);
  assert.equal(authedRes.status, 200);
  const refreshedCookie = authedRes.headers.get("set-cookie") ?? "";
  assert.match(refreshedCookie, new RegExp(`${SESSION_COOKIE_NAME}=`));
  assert.match(refreshedCookie, /HttpOnly/i);
  assert.match(refreshedCookie, /SameSite=lax/i);
  assert.match(refreshedCookie, /Secure/i);
});

test("halaman publik tidak memuat tautan ke login, kasir, atau admin", () => {
  const homeSource = readFileSync(
    path.join(process.cwd(), "src", "app", "page.tsx"),
    "utf8",
  );
  assert.doesNotMatch(homeSource, /\/login|\/kasir|\/admin/);
});
