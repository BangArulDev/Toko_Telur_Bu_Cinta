import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, describe, test } from "node:test";
import dotenv from "dotenv";
import type { Prisma } from "../src/generated/prisma/client";
import { buildNewOrderMessage } from "../src/lib/order-notification";
import type { OnlineOrderReceiptDto } from "../src/lib/online-cart";
import { adminSettingsSchema } from "../src/lib/validation/admin-order";

dotenv.config({ path: ".env.local" });
dotenv.config();

const ORDER: OnlineOrderReceiptDto = {
  id: "1",
  orderNo: "TLR-20261225-0001",
  status: "pending_payment",
  paymentMethod: "cod",
  customerName: "Pembeli Rahasia",
  customerPhone: "6281299990009",
  shipAddress: "Jl. Rahasia No. 1",
  customerNote: "Catatan rahasia",
  subtotal: "45000",
  shippingFee: "0",
  total: "45000",
  totalQtyKg: "1.50",
  payBefore: "2026-12-26T00:00:00.000Z",
  createdAt: "2026-12-25T00:00:00.000Z",
  items: [
    {
      productId: "1",
      productName: "Telur Ayam",
      qtyKg: "1.50",
      unitPrice: "30000",
      lineTotal: "45000.00",
    },
  ],
  bankAccount: { bank: "", accountNo: "", accountName: "" },
};

test("pesan WA memuat isi pesanan tanpa data pribadi pembeli", () => {
  const message = buildNewOrderMessage(ORDER, "https://toko.test/admin/pesanan");
  assert.match(message, /TLR-20261225-0001/);
  assert.match(message, /Telur Ayam: 1,50 kg/);
  assert.match(message, /Total: Rp45\.000 \(1,50 kg\)/);
  assert.match(message, /Bayar: COD/);
  assert.match(message, /https:\/\/toko\.test\/admin\/pesanan/);
  for (const secret of [
    ORDER.customerName,
    ORDER.customerPhone,
    ORDER.shipAddress,
    "Catatan rahasia",
  ]) {
    assert.equal(message.includes(secret), false);
  }
  assert.equal(buildNewOrderMessage(ORDER, null).includes("http"), false);
});

test("nomor WA admin dinormalisasi, boleh kosong, dan ditolak jika salah", () => {
  const parse = (orderNotificationPhone: unknown) =>
    adminSettingsSchema.safeParse({
      storeName: "Toko",
      storeAddress: "",
      storePhone: "",
      openingHours: "",
      bankName: "",
      bankAccountNo: "",
      bankAccountName: "",
      payDeadlineHours: 24,
      codEnabled: true,
      bankTransferEnabled: false,
      lowStockThresholdKg: "5",
      orderNotificationPhone,
    });
  assert.equal(parse("0812-3456-7890").data?.orderNotificationPhone, "6281234567890");
  assert.equal(parse(" ").data?.orderNotificationPhone, "");
  const invalid = parse("12345");
  assert.equal(invalid.success, false);
  assert.equal(invalid.error?.issues[0]?.path.join("."), "orderNotificationPhone");
  // Koma memisahkan beberapa tujuan di Fonnte, jadi tidak boleh lolos
  assert.equal(parse("081234567890,08129999").success, false);
});

describe("pengiriman notifikasi (database)", () => {
  const KEY = "order_notification";
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.FONNTE_TOKEN;
  let originalRow: { value: unknown; updated_by: string | null } | null = null;
  const calls: { url: string; init: RequestInit }[] = [];

  async function db() {
    return (await import("../src/lib/db")).prisma;
  }
  async function setNumber(whatsapp: string) {
    await (await db()).store_settings.upsert({
      where: { key: KEY },
      update: { value: { whatsapp } },
      create: { key: KEY, value: { whatsapp } },
    });
  }
  function stubFetch(reply: () => Response | Promise<Response>) {
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return reply();
    }) as typeof fetch;
  }

  before(async () => {
    originalRow = await (await db()).store_settings.findUnique({
      where: { key: KEY },
      select: { value: true, updated_by: true },
    });
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
    calls.length = 0;
    if (originalToken === undefined) delete process.env.FONNTE_TOKEN;
    else process.env.FONNTE_TOKEN = originalToken;
  });
  after(async () => {
    const prisma = await db();
    await prisma.store_settings.deleteMany({ where: { key: KEY } });
    if (originalRow) {
      await prisma.store_settings.create({
        data: {
          key: KEY,
          value: originalRow.value as Prisma.InputJsonValue,
          updated_by: originalRow.updated_by,
        },
      });
    }
    await prisma.$disconnect();
  });

  test("tidak mengirim apa pun tanpa token atau nomor", async () => {
    const { notifyAdminNewOrder } = await import("../src/lib/order-notification");
    stubFetch(() => Response.json({ status: true }));
    await setNumber("6281234567890");
    delete process.env.FONNTE_TOKEN;
    assert.deepEqual(await notifyAdminNewOrder(ORDER), {
      ok: false,
      reason: "not_configured",
    });
    process.env.FONNTE_TOKEN = "token-uji";
    await setNumber("");
    assert.deepEqual(await notifyAdminNewOrder(ORDER), {
      ok: false,
      reason: "no_number",
    });
    assert.equal(calls.length, 0);
  });

  test("mengirim ke nomor admin dan tidak melempar saat layanan gagal", async () => {
    const { notifyAdminNewOrder } = await import("../src/lib/order-notification");
    process.env.FONNTE_TOKEN = "token-uji";
    await setNumber("6281234567890");

    stubFetch(() => Response.json({ status: true }));
    assert.deepEqual(await notifyAdminNewOrder(ORDER), { ok: true });
    assert.equal(calls[0].url, "https://api.fonnte.com/send");
    const body = calls[0].init.body as URLSearchParams;
    assert.equal(body.get("target"), "6281234567890");
    assert.match(body.get("message") ?? "", /TLR-20261225-0001/);

    const failed = { ok: false, reason: "failed" };
    stubFetch(() => Response.json({ Status: false, reason: "token invalid" }));
    assert.deepEqual(await notifyAdminNewOrder(ORDER), failed);
    stubFetch(() => new Response("<html>", { status: 502 }));
    assert.deepEqual(await notifyAdminNewOrder(ORDER), failed);
    stubFetch(() => Promise.reject(new TypeError("fetch failed")));
    assert.deepEqual(await notifyAdminNewOrder(ORDER), failed);
  });

  test("kiriman ulang pesanan yang sama ditandai bukan pesanan baru", async () => {
    const prisma = await db();
    const { createOnlineOrder } = await import("../src/lib/orders");
    const product = await prisma.products.create({
      data: {
        name: `ZZ-TEST-Notif-${randomUUID()}`,
        price_per_kg: "30000",
        cost_per_kg: "24000",
        stocks: { create: { qty_kg: "5.00" } },
      },
    });
    const send = () =>
      createOnlineOrder(
        {
          items: [{ productId: product.id, qtyKg: "1.00" }],
          customerName: "ZZ-TEST Pembeli",
          customerPhone: "6281299990077",
          shipAddress: "Jl. Uji Coba No. 1, Purwodadi",
          customerNote: null,
          paymentMethod: "cod",
        },
        { counterScope: "zz-test-notif", paymentSettings: [] },
      );
    try {
      const first = await send();
      const second = await send();
      assert.ok(first.kind === "ok" && second.kind === "ok");
      assert.equal(first.isNew, true);
      assert.equal(second.isNew, false);
      assert.equal(first.order.orderNo, second.order.orderNo);
    } finally {
      const items = await prisma.transaction_items.findMany({
        where: { product_id: product.id },
        select: { transaction_id: true },
      });
      const ids = items.map((item) => item.transaction_id);
      await prisma.stock_movements.deleteMany({ where: { product_id: product.id } });
      await prisma.online_orders.deleteMany({ where: { transaction_id: { in: ids } } });
      await prisma.payments.deleteMany({ where: { transaction_id: { in: ids } } });
      await prisma.transactions.deleteMany({ where: { id: { in: ids } } });
      await prisma.products.delete({ where: { id: product.id } });
      await prisma.daily_counters.deleteMany({ where: { scope: "zz-test-notif" } });
    }
  });
});
