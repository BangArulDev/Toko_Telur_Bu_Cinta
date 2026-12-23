import assert from "node:assert/strict";
import test, { after, afterEach, before, describe } from "node:test";
import Decimal from "decimal.js";
import dotenv from "dotenv";
import { Prisma } from "../src/generated/prisma/client";
import {
  MAX_ONLINE_LINE_QTY_KG,
  MAX_ONLINE_ORDER_QTY_KG,
  MIN_ONLINE_QTY_KG,
  ONLINE_QTY_STEP_KG,
  parseOnlineQtyKg,
} from "../src/lib/online-cart";
import { calculatePosTotals } from "../src/lib/pos-calc";
import {
  createOrderSchema,
  parseAndNormalizeIndonesianPhone,
} from "../src/lib/validation/order";

dotenv.config({ path: ".env.local" });
dotenv.config();

test("validasi pesanan online: min/step 0,25 kg, batas 20/50 kg, telepon, nama, alamat, harga klien diabaikan, Origin 403, batas body 413, dan honeypot", async () => {
  process.env.DATABASE_URL ??= "postgresql://user:pass@localhost:5432/db";
  process.env.SESSION_SECRET ??= "test-session-secret-at-least-32-chars-long";

  assert.equal(MIN_ONLINE_QTY_KG, "0.25");
  assert.equal(ONLINE_QTY_STEP_KG, "0.25");
  assert.equal(MAX_ONLINE_LINE_QTY_KG, "20.00");
  assert.equal(MAX_ONLINE_ORDER_QTY_KG, "50.00");

  assert.equal(parseOnlineQtyKg("0,25"), "0.25");
  assert.equal(parseOnlineQtyKg("0.5"), "0.50");
  assert.equal(parseOnlineQtyKg("1,75"), "1.75");
  assert.equal(parseOnlineQtyKg("20"), "20.00");
  assert.equal(parseOnlineQtyKg("0.10"), null);
  assert.equal(parseOnlineQtyKg("0.30"), null);
  assert.equal(parseOnlineQtyKg("0"), null);
  assert.equal(parseOnlineQtyKg("-0.25"), null);
  assert.equal(parseOnlineQtyKg("20.25"), null);

  assert.equal(parseAndNormalizeIndonesianPhone("08123456789"), "628123456789");
  assert.equal(parseAndNormalizeIndonesianPhone("628123456789"), "628123456789");
  assert.equal(parseAndNormalizeIndonesianPhone("+628123456789"), "628123456789");
  assert.equal(parseAndNormalizeIndonesianPhone("0812 3456-789"), "628123456789");
  assert.equal(parseAndNormalizeIndonesianPhone("+62 812-3456-789"), "628123456789");
  assert.equal(
    parseAndNormalizeIndonesianPhone("08123456789"),
    parseAndNormalizeIndonesianPhone("+628123456789"),
  );
  assert.equal(parseAndNormalizeIndonesianPhone("0812345678"), "62812345678"); // 9 digit setelah 62
  assert.equal(parseAndNormalizeIndonesianPhone("0812345678901"), "62812345678901"); // 12 digit setelah 62
  assert.equal(parseAndNormalizeIndonesianPhone("081234567"), null); // 8 digit setelah 62
  assert.equal(parseAndNormalizeIndonesianPhone("08123456789012"), null); // 13 digit setelah 62
  assert.equal(parseAndNormalizeIndonesianPhone("081234567890123"), null); // 14 digit setelah 62
  assert.equal(parseAndNormalizeIndonesianPhone("620812345678"), null); // diawali 0 setelah 62
  assert.equal(parseAndNormalizeIndonesianPhone("+620812345678"), null); // diawali 0 setelah 62
  assert.equal(parseAndNormalizeIndonesianPhone("02112345678"), null); // bukan +62/62/08
  assert.equal(parseAndNormalizeIndonesianPhone("0812abc45678"), null); // huruf ditolak

  // Nama < 2 huruf, alamat < 10 karakter, catatan > 255 karakter ditolak
  const invalidDetails = createOrderSchema.safeParse({
    items: [{ productId: "1", qtyKg: "0.25" }],
    customerName: "A1",
    customerPhone: "08123456789",
    shipAddress: "Purwodadi",
    customerNote: "x".repeat(256),
    paymentMethod: "cod",
  });
  assert.equal(invalidDetails.success, false);

  // Total berat per pesanan > 50 kg ditolak
  const overOrderCap = createOrderSchema.safeParse({
    items: [
      { productId: "1", qtyKg: "20.00" },
      { productId: "2", qtyKg: "20.00" },
      { productId: "3", qtyKg: "10.25" },
    ],
    customerName: "Budi Santoso",
    customerPhone: "+628123456789",
    shipAddress: "Jl. Pemuda No. 10, Purwodadi",
    paymentMethod: "bank_transfer",
  });
  assert.equal(overOrderCap.success, false);

  // Harga/total palsu dari klien diabaikan oleh skema
  const parsedValid = createOrderSchema.safeParse({
    items: [
      {
        productId: "1",
        qtyKg: "0,5",
        unitPrice: "100",
        pricePerKg: "100",
        name: "Palsu",
        lineTotal: "50",
      },
    ],
    customerName: "Siti Aminah",
    customerPhone: "081234567890",
    shipAddress: "Jl. Diponegoro No. 15, Purwodadi",
    customerNote: "  Titip di teras  ",
    paymentMethod: "cod",
    total: "50",
    shippingFee: "0",
  });
  assert.equal(parsedValid.success, true);
  if (parsedValid.success) {
    assert.deepEqual(parsedValid.data, {
      items: [{ productId: "1", qtyKg: "0.50" }],
      customerName: "Siti Aminah",
      customerPhone: "6281234567890",
      shipAddress: "Jl. Diponegoro No. 15, Purwodadi",
      customerNote: "Titip di teras",
      paymentMethod: "cod",
      website: "",
    });
  }

  // Origin 403, body size 413, dan honeypot 201 tanpa menyentuh DB
  const { MAX_ORDER_BODY_BYTES, POST: ordersPost } = await import(
    "../src/app/api/v1/orders/route"
  );

  const evilOriginRes = await ordersPost(
    new Request("http://localhost:3000/api/v1/orders", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "https://evil.example",
        "content-type": "application/json",
      },
      body: JSON.stringify({}),
    }),
  );
  assert.equal(evilOriginRes.status, 403);

  const oversizedRes = await ordersPost(
    new Request("http://localhost:3000/api/v1/orders", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({ pad: "a".repeat(MAX_ORDER_BODY_BYTES + 100) }),
    }),
  );
  assert.equal(oversizedRes.status, 413);

  const honeypotRes = await ordersPost(
    new Request("http://localhost:3000/api/v1/orders", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        items: [{ productId: "1", qtyKg: "0.25" }],
        customerName: "Bot",
        customerPhone: "08123456789",
        shipAddress: "Jl. Spam No. 1 Purwodadi",
        paymentMethod: "cod",
        website: "https://spam.example",
      }),
    }),
  );
  assert.equal(honeypotRes.status, 201);
  const honeypotJson = (await honeypotRes.json()) as { order: { id: string; orderNo: string } };
  assert.equal(honeypotJson.order.id, "0");
  assert.match(honeypotJson.order.orderNo, /^TLR-\d{8}-0000$/);
});

const TEST_PAYMENT_SETTINGS = [
  { key: "payment_methods", value: { cod: true, bank_transfer: true } },
  {
    key: "bank_account",
    value: { bank: "BRI", account_no: "0123456789", account_name: "Uji" },
  },
];

describe("integrasi DB Neon: pesanan online, atomisitas, konkurensi, anti-penyalahgunaan, dan pembersihan ZZ-TEST", () => {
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
    isActive?: boolean;
  }) {
    const { prisma } = await import("../src/lib/db");
    const uniqueName = `ZZ-TEST-ORD-${params.suffix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const product = await prisma.$transaction(
      async (tx) => {
        const p = await tx.products.create({
          data: {
            name: uniqueName,
            price_per_kg: new Prisma.Decimal(params.pricePerKg),
            cost_per_kg: new Prisma.Decimal(params.costPerKg),
            is_active: params.isActive ?? true,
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
    return { product, name: uniqueName };
  }

  async function trackCreatedOrderIds(orderId: bigint, trxId: bigint) {
    const { prisma } = await import("../src/lib/db");
    createdOrderIds.push(orderId);
    createdTransactionIds.push(trxId);

    const [movRows, histRows, payRows, itemRows] = await Promise.all([
      prisma.stock_movements.findMany({
        where: { ref_type: "online_order", ref_id: trxId },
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

    for (const row of movRows) createdMovementIds.push(row.id);
    for (const row of histRows) createdHistoryIds.push(row.id);
    for (const row of payRows) createdPaymentIds.push(row.id);
    for (const row of itemRows) createdTransactionItemIds.push(row.id);
  }

  async function cleanupByRecordedIds() {
    const { prisma } = await import("../src/lib/db");

    // Urutan wajib: stock_movements, order_status_history, payments, online_orders,
    // transaction_items, transactions, stocks, products (hanya baris "ZZ-TEST-")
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

  test("pesanan online mengurangi stok tepat, menyimpan semua tabel, pembulatan satu kali, dan mengabaikan harga klien", async () => {
    const { prisma } = await import("../src/lib/db");
    const { createOnlineOrder, listPublicActiveProducts } = await import(
      "../src/lib/orders"
    );

    const { product, name } = await createTestOrderProduct({
      suffix: "Pembulatan",
      pricePerKg: "27250",
      costPerKg: "23000",
      qtyKg: "2.00",
    });

    const publicCatalog = await listPublicActiveProducts();
    const foundInCatalog = publicCatalog.find((p) => p.name === name);
    assert.ok(foundInCatalog);
    assert.equal("costPerKg" in foundInCatalog, false);
    assert.equal("cost_per_kg" in foundInCatalog, false);

    // Simulasi payload klien dengan harga palsu: Zod mengabaikan harga dari klien
    const clientParsed = createOrderSchema.parse({
      items: [
        { productId: product.id.toString(), qtyKg: "0.25", unitPrice: "1" },
        { productId: product.id.toString(), qtyKg: "0.25", pricePerKg: "1" },
      ],
      customerName: "ZZ-TEST Pelanggan Satu",
      customerPhone: "081234560001",
      shipAddress: "Jl. Purwodadi Raya No. 10",
      customerNote: "Antar pagi",
      paymentMethod: "bank_transfer",
      total: "1",
    });

    // Total di klien memakai kalkulator yang sama dengan server
    const clientCalc = calculatePosTotals(
      clientParsed.items.map((item) => ({
        qtyKg: item.qtyKg,
        unitPrice: foundInCatalog.pricePerKg,
      })),
    );

    const res = await createOnlineOrder(
      {
        items: clientParsed.items.map((item) => ({
          productId: BigInt(item.productId),
          qtyKg: item.qtyKg,
        })),
        customerName: clientParsed.customerName,
        customerPhone: clientParsed.customerPhone,
        shipAddress: clientParsed.shipAddress,
        customerNote: clientParsed.customerNote,
        paymentMethod: clientParsed.paymentMethod,
      },
      {
        counterScope: TEST_COUNTER_SCOPE,
        paymentSettings: TEST_PAYMENT_SETTINGS,
      },
    );

    assert.equal(res.kind, "ok");
    if (res.kind !== "ok") return;

    const orderRow = await prisma.online_orders.findUniqueOrThrow({
      where: { order_no: res.order.orderNo },
    });
    await trackCreatedOrderIds(orderRow.id, orderRow.transaction_id);

    assert.match(res.order.orderNo, /^TLR-\d{8}-\d{4}$/);
    assert.equal(res.order.total, clientCalc.total);
    assert.equal(res.order.total, "13625"); // 0.25*27250 + 0.25*27250 = 13625.00
    assert.equal(res.order.shippingFee, "0");

    const trxRow = await prisma.transactions.findUniqueOrThrow({
      where: { id: orderRow.transaction_id },
    });
    assert.equal(trxRow.source, "online");
    assert.equal(trxRow.status, "pending");
    assert.equal(trxRow.sold_at, null);
    assert.equal(new Decimal(trxRow.shipping_fee.toString()).toFixed(0), "0");
    assert.equal(new Decimal(trxRow.total.toString()).toFixed(0), "13625");

    assert.equal(orderRow.fulfillment, "delivery");
    assert.equal(orderRow.status, "pending_payment");
    assert.equal(orderRow.ship_recipient, "ZZ-TEST Pelanggan Satu");
    assert.equal(orderRow.customer_phone, "6281234560001");
    assert.equal(orderRow.note, "Antar pagi");
    assert.ok(orderRow.pay_before.getTime() > orderRow.created_at.getTime());

    const itemRows = await prisma.transaction_items.findMany({
      where: { transaction_id: orderRow.transaction_id },
      orderBy: { id: "asc" },
    });
    assert.equal(itemRows.length, 2);
    assert.equal(new Decimal(itemRows[0].unit_price.toString()).toFixed(0), "27250");
    assert.equal(new Decimal(itemRows[0].line_total.toString()).toFixed(2), "6812.50");
    assert.equal(new Decimal(itemRows[1].line_total.toString()).toFixed(2), "6812.50");

    const paymentRow = await prisma.payments.findFirstOrThrow({
      where: { transaction_id: orderRow.transaction_id },
    });
    assert.equal(paymentRow.method, "bank_transfer");
    assert.equal(paymentRow.status, "pending");
    assert.equal(new Decimal(paymentRow.amount.toString()).toFixed(0), "13625");

    const historyRows = await prisma.order_status_history.findMany({
      where: { order_id: orderRow.id },
    });
    assert.equal(historyRows.length, 1);
    assert.equal(historyRows[0].from_status, null);
    assert.equal(historyRows[0].to_status, "pending_payment");

    const movRows = await prisma.stock_movements.findMany({
      where: { ref_type: "online_order", ref_id: orderRow.transaction_id },
    });
    assert.equal(movRows.length, 1);
    assert.equal(movRows[0].type, "online_order");
    assert.equal(new Decimal(movRows[0].delta_kg.toString()).toFixed(2), "-0.50");
    assert.equal(new Decimal(movRows[0].qty_after_kg.toString()).toFixed(2), "1.50");

    const stockRow = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockRow.qty_kg.toString()).toFixed(2), "1.50");

    // Uji pembulatan satu kali untuk satu baris pecahan (0.25 x 27250 = 6812.50 -> 6813)
    const oddRoundRes = await createOnlineOrder(
      {
        items: [{ productId: product.id, qtyKg: "0.25" }],
        customerName: "ZZ-TEST Pelanggan Dua",
        customerPhone: "6281234560002",
        shipAddress: "Jl. Purwodadi Raya No. 11",
        customerNote: null,
        paymentMethod: "cod",
      },
      { counterScope: TEST_COUNTER_SCOPE },
    );
    assert.equal(oddRoundRes.kind, "ok");
    if (oddRoundRes.kind !== "ok") return;
    const oddOrderRow = await prisma.online_orders.findUniqueOrThrow({
      where: { order_no: oddRoundRes.order.orderNo },
    });
    await trackCreatedOrderIds(oddOrderRow.id, oddOrderRow.transaction_id);
    assert.equal(oddRoundRes.order.total, "6813");
  });

  test("metode bayar nonaktif atau transfer tanpa rekening ditolak server tanpa mengubah stok", async () => {
    const { prisma } = await import("../src/lib/db");
    const { createOnlineOrder } = await import("../src/lib/orders");

    const { product } = await createTestOrderProduct({
      suffix: "MetodeBayar",
      pricePerKg: "30000",
      costPerKg: "24000",
      qtyKg: "2.00",
    });
    const [, bankRow] = TEST_PAYMENT_SETTINGS;
    const cases = [
      {
        method: "cod" as const,
        settings: [
          { key: "payment_methods", value: { cod: false, bank_transfer: true } },
          bankRow,
        ],
      },
      {
        method: "bank_transfer" as const,
        settings: [
          { key: "payment_methods", value: { cod: true, bank_transfer: false } },
          bankRow,
        ],
      },
      {
        method: "bank_transfer" as const,
        settings: [
          { key: "payment_methods", value: { cod: true, bank_transfer: true } },
          {
            key: "bank_account",
            value: { bank: "BRI", account_no: "", account_name: "Uji" },
          },
        ],
      },
    ];

    for (const item of cases) {
      const res = await createOnlineOrder(
        {
          items: [{ productId: product.id, qtyKg: "0.50" }],
          customerName: "ZZ-TEST Metode",
          customerPhone: "081234560077",
          shipAddress: "Jl. Purwodadi Raya No. 77",
          customerNote: null,
          paymentMethod: item.method,
        },
        { counterScope: TEST_COUNTER_SCOPE, paymentSettings: item.settings },
      );
      if (res.kind === "ok") {
        const row = await prisma.online_orders.findUniqueOrThrow({
          where: { order_no: res.order.orderNo },
        });
        await trackCreatedOrderIds(row.id, row.transaction_id);
      }
      assert.equal(res.kind, "payment_unavailable");
    }

    const stockRow = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockRow.qty_kg.toString()).toFixed(2), "2.00");
  });

  test("stok kurang ditolak tanpa mengubah stok, dan kegagalan tengah transaksi membatalkan semuanya", async () => {
    const { prisma } = await import("../src/lib/db");
    const { createOnlineOrder } = await import("../src/lib/orders");

    const { product } = await createTestOrderProduct({
      suffix: "Rollback",
      pricePerKg: "30000",
      costPerKg: "24000",
      qtyKg: "1.25",
    });

    const overRes = await createOnlineOrder(
      {
        items: [{ productId: product.id, qtyKg: "1.50" }],
        customerName: "ZZ-TEST Stok Kurang",
        customerPhone: "6281234560003",
        shipAddress: "Jl. Purwodadi Barat No. 2",
        customerNote: null,
        paymentMethod: "cod",
      },
      { counterScope: TEST_COUNTER_SCOPE },
    );
    assert.equal(overRes.kind, "insufficient_stock");
    if (overRes.kind === "insufficient_stock") {
      assert.match(overRes.message, /Stok hanya 1,25 kg/);
    }

    const stockAfterOver = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockAfterOver.qty_kg.toString()).toFixed(2), "1.25");

    await assert.rejects(
      () =>
        createOnlineOrder(
          {
            items: [{ productId: product.id, qtyKg: "0.50" }],
            customerName: "ZZ-TEST Gagal Tengah",
            customerPhone: "6281234560004",
            shipAddress: "Jl. Purwodadi Timur No. 5",
            customerNote: null,
            paymentMethod: "cod",
          },
          {
            counterScope: TEST_COUNTER_SCOPE,
            afterStockUpdateHook: async () => {
              throw new Error("Simulasi gagal tengah transaksi");
            },
          },
        ),
      /Simulasi gagal tengah transaksi/,
    );

    const stockAfterFail = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockAfterFail.qty_kg.toString()).toFixed(2), "1.25");

    const movCount = await prisma.stock_movements.count({
      where: { product_id: product.id },
    });
    assert.equal(movCount, 0);

    const itemCount = await prisma.transaction_items.count({
      where: { product_id: product.id },
    });
    assert.equal(itemCount, 0);
  });

  test("dua pesanan serentak tidak membuat stok negatif", async () => {
    const { prisma } = await import("../src/lib/db");
    const { createOnlineOrder } = await import("../src/lib/orders");

    const { product } = await createTestOrderProduct({
      suffix: "Serentak",
      pricePerKg: "30000",
      costPerKg: "24000",
      qtyKg: "0.75",
    });

    const [first, second] = await Promise.all([
      createOnlineOrder(
        {
          items: [{ productId: product.id, qtyKg: "0.50" }],
          customerName: "ZZ-TEST Serentak A",
          customerPhone: "6281234560005",
          shipAddress: "Jl. Purwodadi Selatan No. 8",
          customerNote: null,
          paymentMethod: "cod",
        },
        { counterScope: TEST_COUNTER_SCOPE },
      ),
      createOnlineOrder(
        {
          items: [{ productId: product.id, qtyKg: "0.50" }],
          customerName: "ZZ-TEST Serentak B",
          customerPhone: "6281234560006",
          shipAddress: "Jl. Purwodadi Utara No. 9",
          customerNote: null,
          paymentMethod: "cod",
        },
        { counterScope: TEST_COUNTER_SCOPE },
      ),
    ]);

    const results = [first, second];
    for (const r of results) {
      if (r.kind === "ok") {
        const orderRow = await prisma.online_orders.findUniqueOrThrow({
          where: { order_no: r.order.orderNo },
        });
        await trackCreatedOrderIds(orderRow.id, orderRow.transaction_id);
      }
    }

    assert.equal(results.filter((r) => r.kind === "ok").length, 1);
    assert.equal(results.filter((r) => r.kind === "insufficient_stock").length, 1);

    const stockRow = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockRow.qty_kg.toString()).toFixed(2), "0.25");
  });

  test("satu nomor telepon (08 dan +62 dianggap sama) maksimal 3 pesanan pending_payment termasuk saat serentak", async () => {
    const { prisma } = await import("../src/lib/db");
    const { createOnlineOrder } = await import("../src/lib/orders");

    // Tolak items kosong sebelum Prisma.join
    const emptyRes = await createOnlineOrder(
      {
        items: [],
        customerName: "ZZ-TEST Kosong",
        customerPhone: "081888777666",
        shipAddress: "Jl. Purwodadi Tengah No. 20",
        customerNote: null,
        paymentMethod: "cod",
      },
      { counterScope: TEST_COUNTER_SCOPE },
    );
    assert.equal(emptyRes.kind, "empty_items");

    const { product } = await createTestOrderProduct({
      suffix: "LimitPhone",
      pricePerKg: "30000",
      costPerKg: "24000",
      qtyKg: "5.00",
    });

    // Kirim 2 pesanan awal memakai format berbeda (08.. dan +62..) tanpa pra-normalisasi
    const initialFormats = ["081888777666", "+6281888777666"];
    for (let i = 0; i < initialFormats.length; i += 1) {
      const res = await createOnlineOrder(
        {
          items: [{ productId: product.id, qtyKg: "0.25" }],
          customerName: `ZZ-TEST Limit ${i + 1}`,
          customerPhone: initialFormats[i],
          shipAddress: "Jl. Purwodadi Tengah No. 20",
          customerNote: null,
          paymentMethod: "cod",
        },
        { counterScope: TEST_COUNTER_SCOPE },
      );
      assert.equal(res.kind, "ok");
      if (res.kind === "ok") {
        assert.equal(res.order.customerPhone, "6281888777666");
        const orderRow = await prisma.online_orders.findUniqueOrThrow({
          where: { order_no: res.order.orderNo },
        });
        await trackCreatedOrderIds(orderRow.id, orderRow.transaction_id);
      }
    }

    // Saat sudah ada 2 pending_payment, dua permintaan serentak memakai 08.. dan +62..: hanya 1 berhasil
    const [concurrentA, concurrentB] = await Promise.all([
      createOnlineOrder(
        {
          items: [{ productId: product.id, qtyKg: "0.25" }],
          customerName: "ZZ-TEST Limit Serentak A",
          customerPhone: "081888777666",
          shipAddress: "Jl. Purwodadi Tengah No. 20",
          customerNote: null,
          paymentMethod: "cod",
        },
        { counterScope: TEST_COUNTER_SCOPE },
      ),
      createOnlineOrder(
        {
          items: [{ productId: product.id, qtyKg: "0.25" }],
          customerName: "ZZ-TEST Limit Serentak B",
          customerPhone: "+62 818-8877-7666",
          shipAddress: "Jl. Purwodadi Tengah No. 20",
          customerNote: null,
          paymentMethod: "cod",
        },
        { counterScope: TEST_COUNTER_SCOPE },
      ),
    ]);

    const concurrentResults = [concurrentA, concurrentB];
    for (const r of concurrentResults) {
      if (r.kind === "ok") {
        const orderRow = await prisma.online_orders.findUniqueOrThrow({
          where: { order_no: r.order.orderNo },
        });
        await trackCreatedOrderIds(orderRow.id, orderRow.transaction_id);
      }
    }

    assert.equal(concurrentResults.filter((r) => r.kind === "ok").length, 1);
    assert.equal(
      concurrentResults.filter((r) => r.kind === "too_many_pending").length,
      1,
    );

    const stockRow = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockRow.qty_kg.toString()).toFixed(2), "4.25");
  });

  test("GET /api/v1/catalog hanya mengembalikan produk aktif dan field keranjang tanpa cost_per_kg", async () => {
    const { GET: catalogGet } = await import("../src/app/api/v1/catalog/route");

    const { name: activeName } = await createTestOrderProduct({
      suffix: "CatAktif",
      pricePerKg: "31000",
      costPerKg: "25000",
      qtyKg: "4.00",
      isActive: true,
    });
    const { name: inactiveName } = await createTestOrderProduct({
      suffix: "CatNonaktif",
      pricePerKg: "31000",
      costPerKg: "25000",
      qtyKg: "4.00",
      isActive: false,
    });

    const response = await catalogGet();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");

    const body = (await response.json()) as {
      products: Array<Record<string, unknown>>;
      paymentMethods: string[];
    };
    assert.ok(Array.isArray(body.paymentMethods));
    assert.deepEqual(Object.keys(body).sort(), ["paymentMethods", "products"]);
    const foundActive = body.products.find((p) => p.name === activeName);
    const foundInactive = body.products.find((p) => p.name === inactiveName);

    assert.ok(foundActive);
    assert.equal(foundInactive, undefined);
    assert.deepEqual(Object.keys(foundActive).sort(), [
      "category",
      "description",
      "id",
      "isLowStock",
      "name",
      "photoUrl",
      "pricePerKg",
      "qtyKg",
    ]);
    assert.equal("costPerKg" in foundActive, false);
    assert.equal("cost_per_kg" in foundActive, false);
  });

  test("parseBankAccountSetting dan parsePayDeadlineHours membaca store_settings dengan fallback aman", async () => {
    const { parseBankAccountSetting, parsePayDeadlineHours } = await import(
      "../src/lib/orders"
    );

    assert.deepEqual(parseBankAccountSetting([]), {
      bank: "",
      accountNo: "",
      accountName: "",
    });
    assert.deepEqual(
      parseBankAccountSetting([
        {
          key: "bank_account",
          value: { bank: "BRI", account_no: "1234-5678", account_name: "Bu Cinta" },
        },
      ]),
      {
        bank: "BRI",
        accountNo: "1234-5678",
        accountName: "Bu Cinta",
      },
    );
    assert.equal(parsePayDeadlineHours([]), 24);
    assert.equal(
      parsePayDeadlineHours([{ key: "pay_deadline_hours", value: { hours: 12 } }]),
      12,
    );
  });
});
