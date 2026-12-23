import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, describe, test } from "node:test";
import dotenv from "dotenv";
import { hashPassword, SESSION_COOKIE_NAME } from "../src/lib/auth";
import { isRateLimited } from "../src/lib/rate-limit";

dotenv.config({ path: ".env.local" });
dotenv.config();

const ORIGIN = "http://localhost:3000";
const PHONE = "6281299990001";
const PAYMENT_SETTINGS = [
  { key: "payment_methods", value: { cod: true, bank_transfer: true } },
  {
    key: "bank_account",
    value: { bank: "BRI", account_no: "0123456789", account_name: "Uji" },
  },
  { key: "pay_deadline_hours", value: { hours: 12 } },
];

function post(path: string, body: unknown, cookie?: string): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: {
      host: "localhost:3000",
      origin: ORIGIN,
      "content-type": "application/json",
      // Alamat unik agar pembatas percobaan antartes tidak saling memengaruhi
      "x-forwarded-for": randomUUID(),
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

test("pembatas percobaan menolak setelah batas dan pulih setelah waktunya lewat", () => {
  const key = randomUUID();
  assert.equal(isRateLimited(key, 2, 1000, 0), false);
  assert.equal(isRateLimited(key, 2, 1000, 1), false);
  assert.equal(isRateLimited(key, 2, 1000, 2), true);
  assert.equal(isRateLimited(key, 2, 1000, 1000), false);
});

describe("fitur lanjutan (database)", () => {
  const productIds: bigint[] = [];
  const userIds: string[] = [];

  async function db() {
    return (await import("../src/lib/db")).prisma;
  }

  async function createProduct(qtyKg = "5.00") {
    const prisma = await db();
    const product = await prisma.products.create({
      data: {
        name: `ZZ-TEST-Fitur-${randomUUID()}`,
        price_per_kg: "30000",
        cost_per_kg: "24000",
        stocks: { create: { qty_kg: qtyKg } },
      },
    });
    productIds.push(product.id);
    return product;
  }

  async function createUser(role: "admin" | "cashier", password: string) {
    const prisma = await db();
    const user = await prisma.users.create({
      data: {
        name: `ZZ-TEST ${role}`,
        username: `zz-test-${randomUUID()}`,
        password_hash: await hashPassword(password),
        role,
      },
    });
    userIds.push(user.id);
    return user;
  }

  async function stockOf(productId: bigint) {
    const prisma = await db();
    const row = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: productId },
    });
    return row.qty_kg.toFixed(2);
  }

  async function order(
    productId: bigint,
    options: { method?: "cod" | "bank_transfer"; seenPricePerKg?: string } = {},
  ) {
    const { createOnlineOrder } = await import("../src/lib/orders");
    return createOnlineOrder(
      {
        items: [
          { productId, qtyKg: "1.25", seenPricePerKg: options.seenPricePerKg },
        ],
        customerName: "ZZ-TEST Pembeli",
        customerPhone: PHONE,
        shipAddress: "Jl. Uji Coba No. 1, Purwodadi",
        customerNote: null,
        paymentMethod: options.method ?? "cod",
      },
      { counterScope: "zz-test-fitur", paymentSettings: PAYMENT_SETTINGS },
    );
  }

  async function createdOrder(productId: bigint, method?: "cod" | "bank_transfer") {
    const result = await order(productId, { method });
    assert.equal(result.kind, "ok");
    if (result.kind !== "ok") throw new Error("pesanan gagal");
    return result.order;
  }

  async function login(username: string, password: string) {
    const { POST } = await import("../src/app/api/v1/auth/login/route");
    const response = await POST(post("/api/v1/auth/login", { username, password }));
    const token = response.headers
      .get("set-cookie")
      ?.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`))?.[1];
    return { status: response.status, cookie: `${SESSION_COOKIE_NAME}=${token}` };
  }

  before(async () => {
    await (await db()).$queryRaw`SELECT 1`;
  });

  afterEach(async () => {
    const prisma = await db();
    const items = await prisma.transaction_items.findMany({
      where: { product_id: { in: productIds } },
      select: { transaction_id: true },
    });
    const trxIds = items.map((item) => item.transaction_id);
    await prisma.stock_movements.deleteMany({ where: { product_id: { in: productIds } } });
    await prisma.online_orders.deleteMany({ where: { transaction_id: { in: trxIds } } });
    await prisma.payments.deleteMany({ where: { transaction_id: { in: trxIds } } });
    await prisma.transactions.deleteMany({ where: { id: { in: trxIds } } });
    await prisma.audit_logs.deleteMany({
      where: {
        OR: [
          { user_id: { in: userIds } },
          { entity: "users", entity_id: { in: userIds } },
        ],
      },
    });
    await prisma.products.deleteMany({ where: { id: { in: productIds } } });
    await prisma.users.deleteMany({ where: { id: { in: userIds } } });
    productIds.length = 0;
    userIds.length = 0;
  });

  after(async () => {
    const prisma = await db();
    await prisma.daily_counters.deleteMany({ where: { scope: "zz-test-fitur" } });
    await prisma.$disconnect();
  });

  test("pesanan lewat batas waktu ditutup sekali dan stok tidak kembali dua kali", async () => {
    const prisma = await db();
    const { expireOverdueOrders } = await import("../src/lib/order-expiry");
    const product = await createProduct();

    const overdue = await createdOrder(product.id);
    const paid = await createdOrder(product.id, "bank_transfer");
    const fresh = await createdOrder(product.id);
    assert.equal(await stockOf(product.id), "1.25");
    const deadlineHours =
      (Date.parse(fresh.payBefore) - Date.parse(fresh.createdAt)) / 3_600_000;
    assert.equal(Math.round(deadlineHours), 12);

    const past = new Date(Date.now() - 60_000);
    await prisma.online_orders.updateMany({
      where: { order_no: { in: [overdue.orderNo, paid.orderNo] } },
      data: { pay_before: past },
    });
    await prisma.online_orders.update({
      where: { order_no: paid.orderNo },
      data: { status: "paid" },
    });

    await Promise.all([expireOverdueOrders(), expireOverdueOrders()]);
    await expireOverdueOrders();

    assert.equal(await stockOf(product.id), "2.50");
    const rows = await prisma.online_orders.findMany({
      where: { order_no: { in: [overdue.orderNo, paid.orderNo, fresh.orderNo] } },
      select: { order_no: true, status: true, transactions: { select: { status: true } } },
      orderBy: { id: "asc" },
    });
    assert.deepEqual(
      rows.map((row) => [row.status, row.transactions.status]),
      [
        ["expired", "void"],
        ["paid", "pending"],
        ["pending_payment", "pending"],
      ],
    );
  });

  test("lacak dan batalkan butuh nomor telepon yang cocok, dan hanya sebelum diproses", async () => {
    const prisma = await db();
    const { POST: track } = await import("../src/app/api/v1/orders/track/route");
    const { POST: cancel } = await import("../src/app/api/v1/orders/cancel/route");
    const product = await createProduct();
    const first = await createdOrder(product.id, "bank_transfer");
    const second = await createdOrder(product.id);

    const wrongPhone = await track(
      post("/api/v1/orders/track", { orderNo: first.orderNo, phone: "081299990002" }),
    );
    const wrongNumber = await track(
      post("/api/v1/orders/track", { orderNo: "TLR-20200101-9999", phone: PHONE }),
    );
    assert.equal(wrongPhone.status, 404);
    assert.equal(wrongNumber.status, 404);
    assert.deepEqual(await wrongPhone.json(), await wrongNumber.json());

    const found = await track(
      post("/api/v1/orders/track", {
        orderNo: ` ${first.orderNo.toLowerCase()} `,
        phone: "081299990001",
      }),
    );
    assert.equal(found.status, 200);
    const text = await found.text();
    assert.equal(JSON.parse(text).order.canCancel, true);
    assert.equal(text.includes("Jl. Uji Coba"), false);
    assert.equal(text.includes("ZZ-TEST Pembeli"), false);

    const refused = await cancel(
      post("/api/v1/orders/cancel", { orderNo: first.orderNo, phone: "081299990002" }),
    );
    assert.equal(refused.status, 404);

    const body = { orderNo: first.orderNo, phone: PHONE };
    const cancelled = await cancel(post("/api/v1/orders/cancel", body));
    assert.equal((await cancelled.json()).order.status, "cancelled");
    assert.equal((await cancel(post("/api/v1/orders/cancel", body))).status, 409);
    assert.equal(await stockOf(product.id), "3.75");

    await prisma.online_orders.update({
      where: { order_no: second.orderNo },
      data: { status: "processing" },
    });
    const tooLate = await cancel(
      post("/api/v1/orders/cancel", { orderNo: second.orderNo, phone: PHONE }),
    );
    assert.equal(tooLate.status, 409);
    assert.equal(await stockOf(product.id), "3.75");
  });

  test("harga yang berubah sejak dilihat pembeli menolak pesanan tanpa mengurangi stok", async () => {
    const product = await createProduct();
    assert.equal(
      (await order(product.id, { seenPricePerKg: "29000" })).kind,
      "price_changed",
    );
    assert.equal(await stockOf(product.id), "5.00");
    assert.equal((await order(product.id, { seenPricePerKg: "30000" })).kind, "ok");
  });

  test("admin membatalkan transaksi kasir sekali; kasir ditolak", async () => {
    const prisma = await db();
    const { createPosTransaction, getPosReceiptByTrxNo, listPosTransactionHistory } =
      await import("../src/lib/pos");
    const { POST } = await import(
      "../src/app/api/v1/admin/transactions/[trxNo]/void/route"
    );
    const product = await createProduct();
    const admin = await createUser("admin", "sandi-admin-uji");
    const cashier = await createUser("cashier", "sandi-kasir-uji");
    const sale = await createPosTransaction({
      items: [{ productId: product.id, qtyKg: "2.00" }],
      paidAmount: "60000",
      cashierUserId: cashier.id,
    });
    assert.equal(sale.kind, "ok");
    if (sale.kind !== "ok") return;
    const { trxNo } = sale.summary;

    const send = async (cookie: string, reason: string) =>
      (
        await POST(
          post(`/api/v1/admin/transactions/${trxNo}/void`, { reason }, cookie),
          { params: Promise.resolve({ trxNo }) },
        )
      ).status;
    const cashierLogin = await login(cashier.username, "sandi-kasir-uji");
    const adminLogin = await login(admin.username, "sandi-admin-uji");

    assert.equal(await send(cashierLogin.cookie, "Salah input"), 403);
    assert.equal(await send(adminLogin.cookie, "  "), 400);
    assert.equal(await stockOf(product.id), "3.00");
    assert.equal(await send(adminLogin.cookie, "Salah input"), 200);
    assert.equal(await send(adminLogin.cookie, "Salah input"), 409);
    assert.equal(await stockOf(product.id), "5.00");

    const receipt = await getPosReceiptByTrxNo(trxNo);
    assert.equal(receipt?.status, "void");
    assert.equal(receipt?.voidReason, "Salah input");
    const history = await listPosTransactionHistory({ role: "cashier" });
    assert.equal(history.find((row) => row.trxNo === trxNo)?.isVoid, true);
    const trx = await prisma.transactions.findUniqueOrThrow({ where: { trx_no: trxNo } });
    assert.equal(trx.sold_at, null);
  });

  test("akun terkunci setelah 5 kali salah, dan ganti kata sandi membuka kunci serta mengeluarkan sesi lama", async () => {
    const { POST } = await import("../src/app/api/v1/admin/staff/password/route");
    const { GET: kasirStatus } = await import("../src/app/api/v1/kasir/status/route");
    const admin = await createUser("admin", "sandi-admin-uji");
    const otherAdmin = await createUser("admin", "sandi-admin-dua");
    const cashier = await createUser("cashier", "sandi-kasir-uji");
    const oldSession = await login(cashier.username, "sandi-kasir-uji");
    const adminLogin = await login(admin.username, "sandi-admin-uji");
    const sessionStatus = async (cookie: string) =>
      (
        await kasirStatus(
          new Request(`${ORIGIN}/api/v1/kasir/status`, { headers: { cookie } }),
        )
      ).status;
    const change = async (cookie: string, body: Record<string, string>) =>
      (await POST(post("/api/v1/admin/staff/password", body, cookie))).status;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      assert.equal((await login(cashier.username, "salah")).status, 401);
    }
    assert.equal((await login(cashier.username, "sandi-kasir-uji")).status, 429);
    assert.equal(await sessionStatus(oldSession.cookie), 200);

    const target = { userId: cashier.id, newPassword: "sandi-kasir-baru" };
    assert.equal(await change(oldSession.cookie, target), 403);
    assert.equal(await change(adminLogin.cookie, { ...target, newPassword: "pendek" }), 400);
    assert.equal(await change(adminLogin.cookie, { ...target, userId: otherAdmin.id }), 403);
    assert.equal(await change(adminLogin.cookie, target), 200);
    assert.equal(await sessionStatus(oldSession.cookie), 401);
    assert.equal((await login(cashier.username, "sandi-kasir-baru")).status, 200);

    const own = { userId: admin.id, newPassword: "sandi-admin-baru" };
    assert.equal(await change(adminLogin.cookie, own), 400);
    assert.equal(
      await change(adminLogin.cookie, { ...own, currentPassword: "sandi-admin-uji" }),
      200,
    );
    assert.equal((await login(admin.username, "sandi-admin-baru")).status, 200);
  });
});
