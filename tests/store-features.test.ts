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

test("kuantitas pesanan yang tidak sah ditolak dengan pesan, bukan galat", async () => {
  const { createOrderSchema } = await import("../src/lib/validation/order");
  for (const qtyKg of ["0", "0.10", "0.30", "-1", "", "abc", null]) {
    const result = createOrderSchema.safeParse({
      items: [{ productId: "1", qtyKg }],
      customerName: "Pembeli Uji",
      customerPhone: PHONE,
      shipAddress: "Jl. Uji Coba No. 1, Purwodadi",
      paymentMethod: "cod",
    });
    assert.equal(result.success, false);
    assert.match(result.error?.issues[0].message ?? "", /kelipatan 0,25 kg/);
  }
});

describe("fitur lanjutan (database)", () => {
  const productIds: bigint[] = [];
  const userIds: string[] = [];
  const posRequestIds: string[] = [];
  let orderCount = 0;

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
    options: {
      method?: "cod" | "bank_transfer";
      seenPricePerKg?: string;
      customerNote?: string;
    } = {},
  ) {
    const { createOnlineOrder } = await import("../src/lib/orders");
    orderCount += 1;
    return createOnlineOrder(
      {
        items: [
          { productId, qtyKg: "1.25", seenPricePerKg: options.seenPricePerKg },
        ],
        customerName: "ZZ-TEST Pembeli",
        customerPhone: PHONE,
        shipAddress: "Jl. Uji Coba No. 1, Purwodadi",
        // Berbeda tiap pesanan agar tidak dianggap kiriman ulang
        customerNote: options.customerNote ?? `Uji ${orderCount}`,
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
          { entity: "pos_request", entity_id: { in: posRequestIds } },
        ],
      },
    });
    await prisma.products.deleteMany({ where: { id: { in: productIds } } });
    await prisma.users.deleteMany({ where: { id: { in: userIds } } });
    productIds.length = 0;
    userIds.length = 0;
    posRequestIds.length = 0;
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

  test("pembeli bisa membatalkan pesanan yang sudah dibayar dan melihat status dananya", async () => {
    const { applyAdminOrderAction } = await import("../src/lib/admin-orders");
    const { POST: cancel } = await import("../src/app/api/v1/orders/cancel/route");
    const { POST: track } = await import("../src/app/api/v1/orders/track/route");
    const admin = await createUser("admin", "sandi-admin-uji");
    const product = await createProduct();
    const paid = await createdOrder(product.id, "bank_transfer");
    const act = async (action: "mark_paid" | "confirm_refund") => {
      const result = await applyAdminOrderAction({
        orderId: BigInt(paid.id),
        action,
        actorUserId: admin.id,
      });
      assert.equal(result.kind, "ok");
    };
    await act("mark_paid");

    const body = { orderNo: paid.orderNo, phone: PHONE };
    const read = async () =>
      (await (await track(post("/api/v1/orders/track", body))).json()).order;
    const before = await read();
    assert.equal(before.canCancel, true);
    assert.equal(before.refund, null);

    const response = await cancel(post("/api/v1/orders/cancel", body));
    assert.equal(response.status, 200);
    const cancelled = (await response.json()).order;
    assert.equal(cancelled.status, "cancelled");
    assert.equal(cancelled.refund, "due");
    assert.equal(cancelled.canCancel, false);
    assert.equal(await stockOf(product.id), "5.00");

    await act("confirm_refund");
    assert.equal((await read()).refund, "done");
  });

  test("satu nomor telepon maksimal 5 pesanan per jam", async () => {
    const prisma = await db();
    const product = await createProduct("20.00");
    const numbers: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const created = await createdOrder(product.id);
      numbers.push(created.orderNo);
      // Bukan lagi menunggu, supaya yang diuji batas per jam, bukan batas 3 pesanan
      await prisma.online_orders.update({
        where: { order_no: created.orderNo },
        data: { status: "completed" },
      });
    }
    assert.equal((await order(product.id)).kind, "too_many_recent");
    assert.equal(await stockOf(product.id), "13.75");

    await prisma.online_orders.update({
      where: { order_no: numbers[0] },
      data: { created_at: new Date(Date.now() - 61 * 60 * 1000) },
    });
    assert.equal((await order(product.id)).kind, "ok");
  });

  test("percobaan login lebih dari 10 kali per menit dari satu IP ditolak", async () => {
    const { POST } = await import("../src/app/api/v1/auth/login/route");
    const ip = randomUUID();
    const attempt = async (from: string) => {
      const request = post("/api/v1/auth/login", {
        username: `zz-test-${randomUUID()}`,
        password: "salah-sekali",
      });
      request.headers.set("x-forwarded-for", from);
      return (await POST(request)).status;
    };
    for (let i = 0; i < 10; i += 1) assert.equal(await attempt(ip), 401);
    assert.equal(await attempt(ip), 429);
    assert.equal(await attempt(randomUUID()), 401);
  });

  test("kiriman ulang pesanan yang sama, termasuk serentak, hanya membuat satu pesanan", async () => {
    const prisma = await db();
    const product = await createProduct();
    const send = (customerNote: string) => order(product.id, { customerNote });
    const results = await Promise.all([send("ulang"), send("ulang")]);
    results.push(await send("ulang"));
    const numbers = results.map((r) => (r.kind === "ok" ? r.order.orderNo : r.kind));
    assert.equal(new Set(numbers).size, 1);
    assert.equal(await stockOf(product.id), "3.75");

    const other = await send("beda");
    assert.equal(other.kind === "ok" && other.order.orderNo !== numbers[0], true);
    assert.equal(
      await prisma.transaction_items.count({ where: { product_id: product.id } }),
      2,
    );
  });

  test("melacak pesanan yang baru lewat batas waktu langsung menampilkan kedaluwarsa", async () => {
    const prisma = await db();
    const { POST: track } = await import("../src/app/api/v1/orders/track/route");
    const product = await createProduct();
    for (let round = 0; round < 2; round += 1) {
      const { orderNo } = await createdOrder(product.id);
      await prisma.online_orders.update({
        where: { order_no: orderNo },
        data: { pay_before: new Date(Date.now() - 1000) },
      });
      const response = await track(post("/api/v1/orders/track", { orderNo, phone: PHONE }));
      assert.equal((await response.json()).order.status, "expired");
    }
    assert.equal(await stockOf(product.id), "5.00");
  });

  test("gagal dikirim mengembalikan stok dan tidak masuk laporan", async () => {
    const prisma = await db();
    const { applyAdminOrderAction } = await import("../src/lib/admin-orders");
    const product = await createProduct();
    const { id, orderNo } = await createdOrder(product.id);
    const act = (action: "process" | "ready" | "fail_delivery", reason?: string) =>
      applyAdminOrderAction({ orderId: BigInt(id), action, reason, actorUserId: null });

    await act("process");
    assert.equal((await act("fail_delivery", "Ditolak")).kind, "invalid_transition");
    await act("ready");
    assert.equal((await act("fail_delivery")).kind, "invalid_transition");
    assert.equal(await stockOf(product.id), "3.75");

    const failed = await act("fail_delivery", "Pembeli menolak");
    assert.equal(failed.kind, "ok");
    if (failed.kind !== "ok") return;
    assert.equal(failed.order.status, "cancelled");
    assert.equal(failed.order.cancelReason, "Gagal dikirim: Pembeli menolak");
    assert.equal(failed.order.paymentStatus, "failed");
    assert.equal(await stockOf(product.id), "5.00");
    assert.equal((await act("fail_delivery", "Pembeli menolak")).kind, "invalid_transition");
    assert.equal(await stockOf(product.id), "5.00");

    const saved = await prisma.online_orders.findUniqueOrThrow({
      where: { order_no: orderNo },
      include: { transactions: true },
    });
    assert.equal(saved.transactions.status, "void");
    assert.equal(saved.transactions.sold_at, null);
  });

  test("dana baru tercatat kembali setelah admin memastikannya", async () => {
    const { applyAdminOrderAction, countRefundDueOrders, listAdminOnlineOrders } =
      await import("../src/lib/admin-orders");
    const product = await createProduct();
    const { id, orderNo } = await createdOrder(product.id, "bank_transfer");
    const act = (action: "mark_paid" | "cancel" | "confirm_refund", reason?: string) =>
      applyAdminOrderAction({ orderId: BigInt(id), action, reason, actorUserId: null });
    const before = await countRefundDueOrders();

    await act("mark_paid");
    assert.equal((await act("confirm_refund")).kind, "invalid_transition");
    const cancelled = await act("cancel", "Stok rusak");
    assert.equal(cancelled.kind === "ok" && cancelled.order.paymentStatus, "paid");
    assert.equal(await countRefundDueOrders(), before + 1);
    const due = await listAdminOnlineOrders({ status: "refund_due", q: orderNo });
    assert.deepEqual(due.map((item) => item.orderNo), [orderNo]);

    const refunded = await act("confirm_refund");
    assert.equal(refunded.kind === "ok" && refunded.order.paymentStatus, "refunded");
    assert.equal(
      refunded.kind === "ok" && refunded.order.history.at(-1)?.note,
      "Dana sudah dikembalikan",
    );
    assert.equal(await countRefundDueOrders(), before);
    assert.equal((await act("confirm_refund")).kind, "invalid_transition");
    assert.equal(await stockOf(product.id), "5.00");

    const unpaid = await createdOrder(product.id);
    const refundUnpaid = async () =>
      applyAdminOrderAction({
        orderId: BigInt(unpaid.id),
        action: "confirm_refund",
        actorUserId: null,
      });
    await applyAdminOrderAction({
      orderId: BigInt(unpaid.id),
      action: "cancel",
      reason: "Batal COD",
      actorUserId: null,
    });
    assert.equal((await refundUnpaid()).kind, "invalid_transition");
  });

  test("pemeriksaan pesanan baru khusus admin dan tidak memperpanjang sesi", async () => {
    const { GET } = await import("../src/app/api/v1/admin/orders/new/route");
    const admin = await createUser("admin", "sandi-admin-uji");
    const cashier = await createUser("cashier", "sandi-kasir-uji");
    const get = (cookie: string) =>
      GET(
        new Request("http://localhost:3000/api/v1/admin/orders/new", {
          headers: { cookie },
        }),
      );
    const { cookie } = await login(admin.username, "sandi-admin-uji");
    const first = await get(cookie);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get("set-cookie"), null);
    const before = await first.json();

    const product = await createProduct();
    const created = await createdOrder(product.id);
    const after = await (await get(cookie)).json();
    assert.equal(after.newCount, before.newCount + 1);
    assert.equal(after.latestOrderId, created.id);

    const cashierLogin = await login(cashier.username, "sandi-kasir-uji");
    assert.equal((await get(cashierLogin.cookie)).status, 403);
    assert.equal((await get("")).status, 401);
  });

  test("foto produk diunggah admin, tampil lewat alamat publik, dan terganti", async () => {
    const prisma = await db();
    const { PUT } = await import("../src/app/api/v1/products/[id]/photo/route");
    const { GET } = await import("../src/app/foto-produk/[file]/route");
    const { getSafeProductPhotoUrl } = await import("../src/lib/online-cart-client");
    const admin = await createUser("admin", "sandi-admin-uji");
    const cashier = await createUser("cashier", "sandi-kasir-uji");
    const adminCookie = (await login(admin.username, "sandi-admin-uji")).cookie;
    const cashierCookie = (await login(cashier.username, "sandi-kasir-uji")).cookie;
    const product = await createProduct();
    const upload = (body: Uint8Array<ArrayBuffer>, cookie = adminCookie, id = product.id) =>
      PUT(
        new Request(`http://localhost:3000/api/v1/products/${id}/photo`, {
          method: "PUT",
          headers: { cookie, origin: "http://localhost:3000" },
          body,
        }),
        { params: Promise.resolve({ id: id.toString() }) },
      );
    const show = (url: string) =>
      GET(new Request(`http://localhost:3000${url}`), {
        params: Promise.resolve({ file: url.split("/").at(-1) ?? "" }),
      });
    const jpeg = (fill: number) => {
      const bytes = new Uint8Array(500).fill(fill);
      bytes.set([0xff, 0xd8, 0xff]);
      return bytes;
    };

    assert.equal((await upload(jpeg(1), cashierCookie)).status, 403);
    assert.equal((await upload(new TextEncoder().encode("<svg onload=alert(1)>"))).status, 400);
    assert.equal((await upload(new Uint8Array(500 * 1024))).status, 413);
    assert.equal((await upload(jpeg(1), adminCookie, BigInt("999999999"))).status, 404);

    const firstUpload = await upload(jpeg(1));
    assert.equal(firstUpload.status, 200);
    const firstUrl = (await firstUpload.json()).item.photoUrl as string;
    assert.equal(getSafeProductPhotoUrl(firstUrl), firstUrl);
    const shown = await show(firstUrl);
    assert.equal(shown.headers.get("content-type"), "image/jpeg");
    assert.deepEqual(new Uint8Array(await shown.arrayBuffer()), jpeg(1));

    const secondUrl = (await (await upload(jpeg(2))).json()).item.photoUrl as string;
    assert.notEqual(secondUrl, firstUrl);
    assert.equal((await show(firstUrl)).status, 404);
    assert.equal((await show(secondUrl)).status, 200);
    assert.equal(await prisma.product_photos.count({ where: { product_id: product.id } }), 1);
    assert.equal((await show("/foto-produk/../../rahasia.jpg")).status, 404);
  });

  test("daftar pesanan dibatasi per halaman dan label COD untuk staf benar", async () => {
    const { listAdminOrderPage } = await import("../src/lib/admin-orders");
    const { parseOrderLimit } = await import("../src/lib/validation/admin-order");
    const { getStaffOrderStatusLabel } = await import("../src/lib/order-status");
    const product = await createProduct();
    const orderNos: string[] = [];
    for (let i = 0; i < 3; i += 1) orderNos.unshift((await createdOrder(product.id)).orderNo);

    const q = "ZZ-TEST Pembeli";
    const firstPage = await listAdminOrderPage({ q, limit: 2 });
    assert.deepEqual(firstPage.orders.map((o) => o.orderNo), orderNos.slice(0, 2));
    assert.equal(firstPage.hasMore, true);
    const all = await listAdminOrderPage({ q, limit: 3 });
    assert.deepEqual(all.orders.map((o) => o.orderNo), orderNos);
    assert.equal(all.hasMore, false);

    for (const raw of [null, "", "0", "-5", "abc", "1.5"]) assert.equal(parseOrderLimit(raw), 50);
    assert.equal(parseOrderLimit("100"), 100);
    assert.equal(parseOrderLimit("999999"), 1000);

    assert.equal(getStaffOrderStatusLabel("pending_payment", "cod"), "Menunggu Diproses");
    assert.equal(
      getStaffOrderStatusLabel("pending_payment", "bank_transfer"),
      "Menunggu Pembayaran",
    );
  });

  test("kiriman ulang transaksi kasir, termasuk serentak, hanya tercatat sekali", async () => {
    const { createPosTransaction } = await import("../src/lib/pos");
    const { listRecentAuditLogs } = await import("../src/lib/audit");
    const { getTodaySalesSummary } = await import("../src/lib/reports");
    const product = await createProduct();
    const cashier = await createUser("cashier", "sandi-kasir-uji");
    const other = await createUser("cashier", "sandi-kasir-uji");
    const before = await getTodaySalesSummary();
    const sell = (requestId?: string, cashierUserId = cashier.id) =>
      createPosTransaction({
        items: [{ productId: product.id, qtyKg: "0.50" }],
        paidAmount: "20000",
        cashierUserId,
        requestId,
      });

    const requestId = randomUUID();
    const nextRequestId = randomUUID();
    posRequestIds.push(requestId, nextRequestId);
    const results = await Promise.all([sell(requestId), sell(requestId)]);
    results.push(await sell(requestId));
    const summaries = results.map((r) => {
      assert.equal(r.kind, "ok");
      return r.kind === "ok" ? r.summary : null;
    });
    assert.deepEqual(summaries[1], summaries[0]);
    assert.deepEqual(summaries[2], summaries[0]);
    assert.equal(await stockOf(product.id), "4.50");

    // Penjualan lain dengan isi yang sama tetap tercatat
    for (const again of [await sell(nextRequestId), await sell(), await sell(requestId, other.id)]) {
      assert.equal(again.kind, "ok");
      if (again.kind === "ok") assert.notEqual(again.summary.trxNo, summaries[0]?.trxNo);
    }
    assert.equal(await stockOf(product.id), "3.00");

    const today = await getTodaySalesSummary();
    assert.equal(today.transactionCount - before.transactionCount, 4);
    assert.equal(Number(today.revenue) - Number(before.revenue), 60000);
    assert.ok((await listRecentAuditLogs()).every((log) => log.label !== "pos.request"));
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
