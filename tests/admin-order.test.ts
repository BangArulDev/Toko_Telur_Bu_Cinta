import assert from "node:assert/strict";
import test, { after, afterEach, before, describe } from "node:test";
import Decimal from "decimal.js";
import dotenv from "dotenv";
import { NextRequest } from "next/server";
import { Prisma } from "../src/generated/prisma/client";
import {
  canAccessRoute,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "../src/lib/auth";
import {
  adminOrderActionSchema,
  adminSettingsSchema,
} from "../src/lib/validation/admin-order";
import { proxy } from "../src/proxy";

dotenv.config({ path: ".env.local" });
dotenv.config();

test("validasi admin pesanan/pengaturan, aturan urutan status, dan RBAC admin-only + Origin 403", async () => {
  process.env.DATABASE_URL ??= "postgresql://user:pass@localhost:5432/db";
  process.env.SESSION_SECRET ??= "test-session-secret-at-least-32-chars-long";

  // Validasi aksi cancel wajib beralasan
  assert.equal(
    adminOrderActionSchema.safeParse({ action: "cancel", reason: "" }).success,
    false,
  );
  assert.equal(
    adminOrderActionSchema.safeParse({ action: "cancel", reason: "ab" }).success,
    false,
  );
  assert.equal(
    adminOrderActionSchema.safeParse({
      action: "cancel",
      reason: "Pembeli batal memesan",
    }).success,
    true,
  );
  assert.equal(
    adminOrderActionSchema.safeParse({ action: "process" }).success,
    true,
  );

  // Validasi pengaturan toko
  assert.equal(
    adminSettingsSchema.safeParse({
      storeName: "",
      storeAddress: "",
      storePhone: "",
      bankName: "",
      bankAccountNo: "",
      bankAccountName: "",
      lowStockThresholdKg: "5",
    }).success,
    false,
  );
  const parsedSettings = adminSettingsSchema.safeParse({
    orderNotificationPhone: "",
    storeName: "Toko Telur Bu Cinta",
    storeAddress: "Jl. Pasar Purwodadi",
    storePhone: "08123456789",
    bankName: "BRI",
    bankAccountNo: "0123456789",
    bankAccountName: "Bu Cinta",
    codEnabled: true,
    bankTransferEnabled: true,
    lowStockThresholdKg: "7,5",
    payDeadlineHours: 24,
    openingHours: "",
  });
  assert.equal(parsedSettings.success, true);
  if (parsedSettings.success) {
    assert.equal(parsedSettings.data.lowStockThresholdKg, "7.50");
  }

  // Aturan urutan status sah & penolakan lompatan
  const { resolveAdminOrderTransition } = await import(
    "../src/lib/admin-orders"
  );
  assert.equal(
    resolveAdminOrderTransition("pending_payment", "bank_transfer", "process").ok,
    false,
  );
  assert.equal(
    resolveAdminOrderTransition("pending_payment", "bank_transfer", "mark_paid")
      .ok,
    true,
  );
  assert.equal(
    resolveAdminOrderTransition("pending_payment", "cod", "mark_paid").ok,
    false,
  );
  assert.equal(
    resolveAdminOrderTransition("pending_payment", "cod", "process").ok,
    true,
  );
  assert.equal(
    resolveAdminOrderTransition("pending_payment", "cod", "ready").ok,
    false,
  );
  assert.equal(
    resolveAdminOrderTransition("processing", "cod", "complete").ok,
    false,
  );
  assert.equal(
    resolveAdminOrderTransition("ready", "cod", "complete").ok,
    true,
  );
  for (const method of ["cod", "bank_transfer"]) {
    for (const status of ["pending_payment", "paid", "processing"]) {
      assert.equal(
        resolveAdminOrderTransition(status, method, "cancel").ok,
        true,
        `pesanan ${method} berstatus ${status} harus bisa dibatalkan`,
      );
    }
    const cancelReady = resolveAdminOrderTransition("ready", method, "cancel");
    assert.equal(cancelReady.ok, false);
    if (!cancelReady.ok) {
      assert.match(cancelReady.message, /Siap\/Dikirim/);
    }
  }
  assert.equal(
    resolveAdminOrderTransition("completed", "cod", "cancel").ok,
    false,
  );
  assert.equal(
    resolveAdminOrderTransition("cancelled", "cod", "process").ok,
    false,
  );

  // Akses rute halaman & API hanya untuk admin
  assert.equal(canAccessRoute("cashier", "/admin/pesanan"), false);
  assert.equal(canAccessRoute("cashier", "/admin/pengaturan"), false);
  assert.equal(canAccessRoute("cashier", "/api/v1/admin/orders"), false);
  assert.equal(canAccessRoute("cashier", "/api/v1/admin/orders/1/action"), false);
  assert.equal(canAccessRoute("cashier", "/api/v1/admin/settings"), false);
  assert.equal(canAccessRoute("admin", "/admin/pesanan"), true);
  assert.equal(canAccessRoute("admin", "/admin/pengaturan"), true);
  assert.equal(canAccessRoute("admin", "/api/v1/admin/orders"), true);
  assert.equal(canAccessRoute("admin", "/api/v1/admin/settings"), true);

  const anonOrdersPage = await proxy(
    new NextRequest("https://example.com/admin/pesanan"),
  );
  assert.equal(anonOrdersPage.status, 307);
  assert.equal(
    new URL(anonOrdersPage.headers.get("location")!).pathname,
    "/login",
  );

  const anonSettingsPage = await proxy(
    new NextRequest("https://example.com/admin/pengaturan"),
  );
  assert.equal(anonSettingsPage.status, 307);
  assert.equal(
    new URL(anonSettingsPage.headers.get("location")!).pathname,
    "/login",
  );

  const { GET: adminOrdersGet } = await import(
    "../src/app/api/v1/admin/orders/route"
  );
  const { POST: adminOrderActionPost } = await import(
    "../src/app/api/v1/admin/orders/[id]/action/route"
  );
  const { GET: adminSettingsGet, PUT: adminSettingsPut } = await import(
    "../src/app/api/v1/admin/settings/route"
  );

  const anonApiRes = await adminOrdersGet(
    new Request("http://localhost:3000/api/v1/admin/orders"),
  );
  assert.equal(anonApiRes.status, 401);

  const anonSettingsRes = await adminSettingsGet(
    new Request("http://localhost:3000/api/v1/admin/settings"),
  );
  assert.equal(anonSettingsRes.status, 401);

  const evilRes = await adminOrderActionPost(
    new Request("http://localhost:3000/api/v1/admin/orders/1/action", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "https://evil.example",
        "content-type": "application/json",
      },
      body: JSON.stringify({ action: "process" }),
    }),
    { params: Promise.resolve({ id: "1" }) },
  );
  assert.equal(evilRes.status, 403);

  const evilSettingsPut = await adminSettingsPut(
    new Request("http://localhost:3000/api/v1/admin/settings", {
      method: "PUT",
      headers: {
        host: "localhost:3000",
        origin: "https://evil.example",
        "content-type": "application/json",
      },
      body: JSON.stringify({}),
    }),
  );
  assert.equal(evilSettingsPut.status, 403);
});

const TEST_PAYMENT_SETTINGS = [
  { key: "payment_methods", value: { cod: true, bank_transfer: true } },
  {
    key: "bank_account",
    value: { bank: "BRI", account_no: "0123456789", account_name: "Uji" },
  },
];

describe("integrasi DB Neon: alur status admin pesanan, pembatalan, laporan v_sales_items, pengaturan, dan RBAC kasir (ZZ-TEST-)", () => {
  const TEST_COUNTER_SCOPE = "ZZ-TEST-order";
  const createdMovementIds: bigint[] = [];
  const createdHistoryIds: bigint[] = [];
  const createdPaymentIds: bigint[] = [];
  const createdOrderIds: bigint[] = [];
  const createdTransactionItemIds: bigint[] = [];
  const createdTransactionIds: bigint[] = [];
  const createdStockProductIds: bigint[] = [];
  const createdProductIds: bigint[] = [];

  async function createTestOrderProduct(params: {
    suffix: string;
    pricePerKg: string;
    costPerKg: string;
    qtyKg: string;
  }) {
    const { prisma } = await import("../src/lib/db");
    const uniqueName = `ZZ-TEST-ADMORD-${params.suffix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const product = await prisma.$transaction(
      async (tx) => {
        const p = await tx.products.create({
          data: {
            name: uniqueName,
            price_per_kg: new Prisma.Decimal(params.pricePerKg),
            cost_per_kg: new Prisma.Decimal(params.costPerKg),
            is_active: true,
          },
        });
        await tx.stocks.create({
          data: {
            product_id: p.id,
            qty_kg: new Prisma.Decimal(params.qtyKg),
          },
        });
        return p;
      },
      { maxWait: 10000, timeout: 15000 },
    );

    createdProductIds.push(product.id);
    createdStockProductIds.push(product.id);
    return product;
  }

  async function trackOrderGraph(orderId: bigint, trxId: bigint) {
    const { prisma } = await import("../src/lib/db");
    createdOrderIds.push(orderId);
    createdTransactionIds.push(trxId);

    const [movRows, histRows, payRows, itemRows] = await Promise.all([
      prisma.stock_movements.findMany({
        where: { ref_id: trxId },
        select: { id: true },
      }),
      prisma.order_status_history.findMany({
        where: { order_id: orderId },
        select: { id: true },
      }),
      prisma.payments.findMany({
        where: { transaction_id: trxId },
        select: { id: true },
      }),
      prisma.transaction_items.findMany({
        where: { transaction_id: trxId },
        select: { id: true },
      }),
    ]);

    for (const r of movRows) createdMovementIds.push(r.id);
    for (const r of histRows) createdHistoryIds.push(r.id);
    for (const r of payRows) createdPaymentIds.push(r.id);
    for (const r of itemRows) createdTransactionItemIds.push(r.id);
  }

  async function cleanupByRecordedIds() {
    const { prisma } = await import("../src/lib/db");

    // Re-sync stock_movements & order_status_history created during actions by tracked transaction/order IDs
    if (createdTransactionIds.length > 0) {
      const extraMovs = await prisma.stock_movements.findMany({
        where: { ref_id: { in: createdTransactionIds } },
        select: { id: true },
      });
      for (const m of extraMovs) {
        if (!createdMovementIds.includes(m.id)) {
          createdMovementIds.push(m.id);
        }
      }
    }
    if (createdOrderIds.length > 0) {
      const extraHist = await prisma.order_status_history.findMany({
        where: { order_id: { in: createdOrderIds } },
        select: { id: true },
      });
      for (const h of extraHist) {
        if (!createdHistoryIds.includes(h.id)) {
          createdHistoryIds.push(h.id);
        }
      }
    }

    if (createdMovementIds.length > 0) {
      await prisma.stock_movements.deleteMany({
        where: { id: { in: createdMovementIds } },
      });
      createdMovementIds.length = 0;
    }
    if (createdHistoryIds.length > 0) {
      await prisma.order_status_history.deleteMany({
        where: { id: { in: createdHistoryIds } },
      });
      createdHistoryIds.length = 0;
    }
    if (createdPaymentIds.length > 0) {
      await prisma.payments.deleteMany({
        where: { id: { in: createdPaymentIds } },
      });
      createdPaymentIds.length = 0;
    }
    if (createdOrderIds.length > 0) {
      await prisma.online_orders.deleteMany({
        where: { id: { in: createdOrderIds } },
      });
      createdOrderIds.length = 0;
    }
    if (createdTransactionItemIds.length > 0) {
      await prisma.transaction_items.deleteMany({
        where: { id: { in: createdTransactionItemIds } },
      });
      createdTransactionItemIds.length = 0;
    }
    if (createdTransactionIds.length > 0) {
      await prisma.transactions.deleteMany({
        where: { id: { in: createdTransactionIds } },
      });
      createdTransactionIds.length = 0;
    }
    if (createdStockProductIds.length > 0) {
      await prisma.stocks.deleteMany({
        where: { product_id: { in: createdStockProductIds } },
      });
      createdStockProductIds.length = 0;
    }
    if (createdProductIds.length > 0) {
      await prisma.products.deleteMany({
        where: {
          id: { in: createdProductIds },
          name: { startsWith: "ZZ-TEST-" },
        },
      });
      createdProductIds.length = 0;
    }
  }

  before(async () => {
    const { prisma } = await import("../src/lib/db");
    await prisma.$queryRawUnsafe("SELECT 1");
  });

  afterEach(async () => {
    await cleanupByRecordedIds();
  });

  after(async () => {
    await cleanupByRecordedIds();
    const { prisma } = await import("../src/lib/db");
    await prisma.daily_counters.deleteMany({
      where: { scope: TEST_COUNTER_SCOPE },
    });
    await prisma.$disconnect();
  });

  test("alur status transfer & COD sah, lompatan ditolak, dan hanya Selesai masuk laporan v_sales_items", async () => {
    const { prisma } = await import("../src/lib/db");
    const { createOnlineOrder } = await import("../src/lib/orders");
    const {
      applyAdminOrderAction,
      countNewOnlineOrders,
      listAdminOnlineOrders,
    } = await import("../src/lib/admin-orders");

    const adminUser = await prisma.users.findFirst({
      where: { role: "admin", is_active: true },
      select: { id: true },
    });
    const product = await createTestOrderProduct({
      suffix: "Alur",
      pricePerKg: "30000",
      costPerKg: "24000",
      qtyKg: "5.00",
    });

    // 1. Transfer bank: pending_payment -> mark_paid -> process -> ready -> complete
    const transferOrderRes = await createOnlineOrder(
      {
        items: [{ productId: product.id, qtyKg: "1.00" }],
        customerName: "ZZ-TEST Transfer",
        customerPhone: "081200000101",
        shipAddress: "Jl. Purwodadi Indah No. 1",
        customerNote: "Transfer ya",
        paymentMethod: "bank_transfer",
      },
      {
        counterScope: TEST_COUNTER_SCOPE,
        paymentSettings: TEST_PAYMENT_SETTINGS,
      },
    );
    assert.equal(transferOrderRes.kind, "ok");
    if (transferOrderRes.kind !== "ok") return;

    const transferOrderRow = await prisma.online_orders.findUniqueOrThrow({
      where: { order_no: transferOrderRes.order.orderNo },
    });
    await trackOrderGraph(transferOrderRow.id, transferOrderRow.transaction_id);

    const afterCreateCount = await countNewOnlineOrders();
    assert.ok(afterCreateCount >= 1);
    const pendingList = await listAdminOnlineOrders({ status: "pending_payment" });
    assert.equal(
      pendingList.some((o) => o.id === transferOrderRow.id.toString()),
      true,
    );

    // Lompatan sebelum dibayar harus ditolak
    const jumpProcess = await applyAdminOrderAction({
      orderId: transferOrderRow.id,
      action: "process",
      actorUserId: adminUser?.id ?? null,
    });
    assert.equal(jumpProcess.kind, "invalid_transition");

    const jumpComplete = await applyAdminOrderAction({
      orderId: transferOrderRow.id,
      action: "complete",
      actorUserId: adminUser?.id ?? null,
    });
    assert.equal(jumpComplete.kind, "invalid_transition");

    // Belum masuk laporan v_sales_items saat pending_payment
    const reportRowsPending = await prisma.$queryRaw<{ transaction_id: bigint }[]>`
      SELECT transaction_id FROM v_sales_items WHERE transaction_id = ${transferOrderRow.transaction_id}
    `;
    assert.equal(reportRowsPending.length, 0);

    // Tandai dibayar
    const paidRes = await applyAdminOrderAction({
      orderId: transferOrderRow.id,
      action: "mark_paid",
      actorUserId: adminUser?.id ?? null,
    });
    assert.equal(paidRes.kind, "ok");
    if (paidRes.kind !== "ok") return;
    assert.equal(paidRes.order.status, "paid");
    assert.equal(paidRes.order.paymentStatus, "paid");
    assert.ok(paidRes.order.paidAt);

    const pendingAfterPaid = await listAdminOnlineOrders({
      status: "pending_payment",
    });
    assert.equal(
      pendingAfterPaid.some((o) => o.id === transferOrderRow.id.toString()),
      false,
    );

    // Belum masuk laporan saat paid
    const reportRowsPaid = await prisma.$queryRaw<{ transaction_id: bigint }[]>`
      SELECT transaction_id FROM v_sales_items WHERE transaction_id = ${transferOrderRow.transaction_id}
    `;
    assert.equal(reportRowsPaid.length, 0);

    // Proses -> Siap/Dikirim -> Selesai
    const processRes = await applyAdminOrderAction({
      orderId: transferOrderRow.id,
      action: "process",
      actorUserId: adminUser?.id ?? null,
    });
    assert.equal(processRes.kind, "ok");

    const readyRes = await applyAdminOrderAction({
      orderId: transferOrderRow.id,
      action: "ready",
      actorUserId: adminUser?.id ?? null,
    });
    assert.equal(readyRes.kind, "ok");

    const reportRowsReady = await prisma.$queryRaw<{ transaction_id: bigint }[]>`
      SELECT transaction_id FROM v_sales_items WHERE transaction_id = ${transferOrderRow.transaction_id}
    `;
    assert.equal(reportRowsReady.length, 0);

    const completeRes = await applyAdminOrderAction({
      orderId: transferOrderRow.id,
      action: "complete",
      actorUserId: adminUser?.id ?? null,
    });
    assert.equal(completeRes.kind, "ok");
    if (completeRes.kind !== "ok") return;
    assert.equal(completeRes.order.status, "completed");
    assert.equal(completeRes.order.transactionStatus, "completed");
    assert.ok(completeRes.order.soldAt);
    assert.equal(completeRes.order.history.length, 5); // null->pending_payment->paid->processing->ready->completed

    // Setelah Selesai barulah masuk laporan v_sales_items
    const reportRowsCompleted = await prisma.$queryRaw<{ transaction_id: bigint }[]>`
      SELECT transaction_id FROM v_sales_items WHERE transaction_id = ${transferOrderRow.transaction_id}
    `;
    assert.equal(reportRowsCompleted.length, 1);

    // 2. COD: pending_payment -> process -> ready -> complete (konfirmasi bayar saat Selesai)
    const codRes = await createOnlineOrder(
      {
        items: [{ productId: product.id, qtyKg: "0.50" }],
        customerName: "ZZ-TEST COD",
        customerPhone: "081200000102",
        shipAddress: "Jl. Purwodadi Indah No. 2",
        customerNote: null,
        paymentMethod: "cod",
      },
      { counterScope: TEST_COUNTER_SCOPE },
    );
    assert.equal(codRes.kind, "ok");
    if (codRes.kind !== "ok") return;
    const codRow = await prisma.online_orders.findUniqueOrThrow({
      where: { order_no: codRes.order.orderNo },
    });
    await trackOrderGraph(codRow.id, codRow.transaction_id);

    const codMarkPaid = await applyAdminOrderAction({
      orderId: codRow.id,
      action: "mark_paid",
      actorUserId: adminUser?.id ?? null,
    });
    assert.equal(codMarkPaid.kind, "invalid_transition");

    assert.equal(
      (
        await applyAdminOrderAction({
          orderId: codRow.id,
          action: "process",
          actorUserId: adminUser?.id ?? null,
        })
      ).kind,
      "ok",
    );
    assert.equal(
      (
        await applyAdminOrderAction({
          orderId: codRow.id,
          action: "ready",
          actorUserId: adminUser?.id ?? null,
        })
      ).kind,
      "ok",
    );

    // Pesanan Siap/Dikirim tidak dapat dibatalkan dan stok tidak berubah
    const stockBeforeCancelReady = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    const cancelReady = await applyAdminOrderAction({
      orderId: codRow.id,
      action: "cancel",
      reason: "ZZ-TEST coba batal saat siap",
      actorUserId: adminUser?.id ?? null,
    });
    assert.equal(cancelReady.kind, "invalid_transition");
    const stockAfterCancelReady = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(
      stockAfterCancelReady.qty_kg.toString(),
      stockBeforeCancelReady.qty_kg.toString(),
    );

    const codComplete = await applyAdminOrderAction({
      orderId: codRow.id,
      action: "complete",
      actorUserId: adminUser?.id ?? null,
    });
    assert.equal(codComplete.kind, "ok");
    if (codComplete.kind === "ok") {
      assert.equal(codComplete.order.paymentStatus, "paid");
      assert.ok(codComplete.order.paidAt);
      assert.ok(codComplete.order.soldAt);
    }

    // Daftar admin mengurutkan terbaru di atas dan filter status bekerja
    const completedList = await listAdminOnlineOrders({ status: "completed" });
    const codIdx = completedList.findIndex((o) => o.id === codRow.id.toString());
    const transferIdx = completedList.findIndex(
      (o) => o.id === transferOrderRow.id.toString(),
    );
    assert.ok(codIdx !== -1 && transferIdx !== -1);
    assert.ok(codIdx < transferIdx);

    // Pencarian nomor pesanan dan nama pelanggan, digabung dengan filter status
    const transferNo = transferOrderRow.order_no;
    const searchIds = async (q: string, status?: "completed" | "cancelled") =>
      (await listAdminOnlineOrders({ q, status })).map((o) => o.id);
    const transferId = transferOrderRow.id.toString();
    const codId = codRow.id.toString();

    assert.deepEqual(await searchIds(transferNo), [transferId]);
    assert.deepEqual(await searchIds(`  ${transferNo.toLowerCase()} `), [
      transferId,
    ]);
    assert.ok((await searchIds("zz-test cod")).includes(codId));
    assert.equal((await searchIds("zz-test cod")).includes(transferId), false);
    assert.ok((await searchIds("zz-test cod", "completed")).includes(codId));
    assert.equal(
      (await searchIds("zz-test cod", "cancelled")).includes(codId),
      false,
    );
    // Karakter % dan _ dicari apa adanya, bukan sebagai wildcard
    assert.deepEqual(await searchIds("ZZ%COD"), []);
    assert.deepEqual(await searchIds("ZZ_TEST COD"), []);
  });

  test("pembatalan dengan alasan wajib me-void transaksi, mengembalikan stok atomik, mencatat release, dan tidak masuk laporan", async () => {
    const { prisma } = await import("../src/lib/db");
    const { createOnlineOrder } = await import("../src/lib/orders");
    const { applyAdminOrderAction } = await import("../src/lib/admin-orders");

    const adminUser = await prisma.users.findFirst({
      where: { role: "admin", is_active: true },
      select: { id: true },
    });
    const product = await createTestOrderProduct({
      suffix: "Batal",
      pricePerKg: "32000",
      costPerKg: "25000",
      qtyKg: "4.00",
    });

    const created = await createOnlineOrder(
      {
        items: [{ productId: product.id, qtyKg: "1.50" }],
        customerName: "ZZ-TEST Batal",
        customerPhone: "081200000103",
        shipAddress: "Jl. Purwodadi Barat No. 3",
        customerNote: null,
        paymentMethod: "cod",
      },
      { counterScope: TEST_COUNTER_SCOPE },
    );
    assert.equal(created.kind, "ok");
    if (created.kind !== "ok") return;

    const orderRow = await prisma.online_orders.findUniqueOrThrow({
      where: { order_no: created.order.orderNo },
    });
    await trackOrderGraph(orderRow.id, orderRow.transaction_id);

    const stockAfterOrder = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockAfterOrder.qty_kg.toString()).toFixed(2), "2.50");

    // Proses dulu lalu batalkan tanpa alasan -> ditolak
    assert.equal(
      (
        await applyAdminOrderAction({
          orderId: orderRow.id,
          action: "process",
          actorUserId: adminUser?.id ?? null,
        })
      ).kind,
      "ok",
    );

    const cancelNoReason = await applyAdminOrderAction({
      orderId: orderRow.id,
      action: "cancel",
      reason: "  ",
      actorUserId: adminUser?.id ?? null,
    });
    assert.equal(cancelNoReason.kind, "invalid_transition");

    const cancelOk = await applyAdminOrderAction({
      orderId: orderRow.id,
      action: "cancel",
      reason: "Pelanggan membatalkan via telepon",
      actorUserId: adminUser?.id ?? null,
    });
    assert.equal(cancelOk.kind, "ok");
    if (cancelOk.kind !== "ok") return;

    assert.equal(cancelOk.order.status, "cancelled");
    assert.equal(cancelOk.order.transactionStatus, "void");
    assert.equal(cancelOk.order.soldAt, null);
    assert.equal(cancelOk.order.cancelReason, "Pelanggan membatalkan via telepon");

    // Stok kembali tepat 4.00 kg
    const stockAfterCancel = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockAfterCancel.qty_kg.toString()).toFixed(2), "4.00");

    // Tercatat di stock_movements type 'release' ref_type 'online_order_cancel'
    const releaseMovs = await prisma.stock_movements.findMany({
      where: {
        ref_type: "online_order_cancel",
        ref_id: orderRow.transaction_id,
      },
    });
    assert.equal(releaseMovs.length, 1);
    assert.equal(releaseMovs[0].type, "release");
    assert.equal(new Decimal(releaseMovs[0].delta_kg.toString()).toFixed(2), "1.50");
    assert.equal(new Decimal(releaseMovs[0].qty_after_kg.toString()).toFixed(2), "4.00");
    assert.equal(releaseMovs[0].reason, "Pelanggan membatalkan via telepon");

    // Tidak masuk laporan v_sales_items
    const reportRows = await prisma.$queryRaw<{ transaction_id: bigint }[]>`
      SELECT transaction_id FROM v_sales_items WHERE transaction_id = ${orderRow.transaction_id}
    `;
    assert.equal(reportRows.length, 0);

    // Pembatalan ulang ditolak
    const cancelAgain = await applyAdminOrderAction({
      orderId: orderRow.id,
      action: "cancel",
      reason: "Coba batal lagi",
      actorUserId: adminUser?.id ?? null,
    });
    assert.equal(cancelAgain.kind, "invalid_transition");
  });

  test("kasir ditolak 403 di API admin pesanan & pengaturan, dan pengaturan tersimpan di store_settings lalu dipulihkan", async () => {
    const { prisma } = await import("../src/lib/db");
    const { GET: adminOrdersGet } = await import(
      "../src/app/api/v1/admin/orders/route"
    );
    const { PUT: adminSettingsPut } = await import(
      "../src/app/api/v1/admin/settings/route"
    );
    const { getAdminStoreSettings, saveAdminStoreSettings } = await import(
      "../src/lib/admin-settings"
    );

    const cashierUser = await prisma.users.findFirst({
      where: { role: "cashier", is_active: true },
      select: { id: true },
    });
    if (cashierUser) {
      const cashierToken = await signSessionToken({
        id: cashierUser.id,
        role: "cashier",
      });
      const cashierCookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(cashierToken)}`;

      const ordersRes = await adminOrdersGet(
        new Request("http://localhost:3000/api/v1/admin/orders", {
          headers: { cookie: cashierCookie },
        }),
      );
      assert.equal(ordersRes.status, 403);

      const settingsPutRes = await adminSettingsPut(
        new Request("http://localhost:3000/api/v1/admin/settings", {
          method: "PUT",
          headers: {
            host: "localhost:3000",
            origin: "http://localhost:3000",
            cookie: cashierCookie,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            storeName: "Kasir Tidak Boleh",
            storeAddress: "",
            storePhone: "",
            bankName: "",
            bankAccountNo: "",
            bankAccountName: "",
            lowStockThresholdKg: "5",
          }),
        }),
      );
      assert.equal(settingsPutRes.status, 403);
    }

    // Simpan snapshot asli store_settings lalu uji pembaruan dan pulihkan kembali
    const originalRows = await prisma.store_settings.findMany({
      where: {
        key: {
          in: [
            "store_profile",
            "bank_account",
            "low_stock_threshold",
            "payment_methods",
            "opening_hours",
            "pay_deadline_hours",
            "order_notification",
          ],
        },
      },
    });

    const adminUser = await prisma.users.findFirst({
      where: { role: "admin", is_active: true },
      select: { id: true },
    });

    try {
      const saved = await saveAdminStoreSettings({
        input: {
          storeName: "ZZ-TEST Toko Bu Cinta",
          storeAddress: "Jl. Purwodadi Uji",
          storePhone: "081234567890",
          openingHours: "Setiap hari 07.00-17.00",
          payDeadlineHours: 12,
          bankName: "BCA",
          bankAccountNo: "99887766",
          bankAccountName: "Bu Cinta Uji",
          codEnabled: false,
          bankTransferEnabled: true,
          lowStockThresholdKg: "7.50",
          orderNotificationPhone: "6281234567890",
        },
        actorUserId: adminUser?.id ?? null,
      });

      assert.equal(saved.storeName, "ZZ-TEST Toko Bu Cinta");
      assert.equal(saved.bankName, "BCA");
      assert.equal(saved.lowStockThresholdKg, "7.50");

      const reloaded = await getAdminStoreSettings();
      assert.equal(reloaded.storeAddress, "Jl. Purwodadi Uji");
      assert.equal(reloaded.bankAccountNo, "99887766");
      assert.equal(reloaded.orderNotificationPhone, "6281234567890");
      assert.equal(reloaded.lowStockThresholdKg, "7.50");
      assert.equal(reloaded.openingHours, "Setiap hari 07.00-17.00");
      assert.equal(reloaded.payDeadlineHours, 12);
      assert.equal(reloaded.codEnabled, false);
      assert.equal(reloaded.bankTransferEnabled, true);
    } finally {
      for (const row of originalRows) {
        await prisma.store_settings.upsert({
          where: { key: row.key },
          update: {
            value: row.value as Prisma.InputJsonValue,
            updated_by: row.updated_by,
          },
          create: {
            key: row.key,
            value: row.value as Prisma.InputJsonValue,
            updated_by: row.updated_by,
          },
        });
      }
    }
  });
});
