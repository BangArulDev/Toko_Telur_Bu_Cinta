import assert from "node:assert/strict";
import test, { after, afterEach, before, describe } from "node:test";
import Decimal from "decimal.js";
import dotenv from "dotenv";
import ExcelJS from "exceljs";
import { NextRequest } from "next/server";
import { Prisma } from "../src/generated/prisma/client";
import {
  canAccessRoute,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "../src/lib/auth";
import {
  getJakartaDateTimeParts,
  resolveJakartaReportRange,
} from "../src/lib/validation/report";
import { proxy } from "../src/proxy";

dotenv.config({ path: ".env.local" });
dotenv.config();

test("validasi rentang tanggal Asia/Jakarta, pembulatan modal per transaksi, dan RBAC /admin/laporan + /api/v1/reports", async () => {
  process.env.DATABASE_URL ??= "postgresql://user:pass@localhost:5432/db";
  process.env.SESSION_SECRET ??= "test-session-secret-at-least-32-chars-long";
  const { computeTransactionReportValues } = await import("../src/lib/reports");

  // Rentang tanggal Asia/Jakarta (2026-12-07 01:00 WIB = 2026-12-06 18:00 UTC)
  const nowMorningWib = new Date("2026-12-06T18:00:00.000Z");
  const todayRange = resolveJakartaReportRange({
    preset: "today",
    now: nowMorningWib,
  });
  assert.equal(todayRange.ok, true);
  if (todayRange.ok) {
    assert.equal(todayRange.range.fromYmd, "2026-12-07");
    assert.equal(todayRange.range.toYmd, "2026-12-07");
    assert.equal(
      todayRange.range.startUtc.toISOString(),
      "2026-12-06T17:00:00.000Z",
    );
    assert.equal(
      todayRange.range.endExclusiveUtc.toISOString(),
      "2026-12-07T17:00:00.000Z",
    );
  }

  const invalidCustom = resolveJakartaReportRange({
    preset: "custom",
    from: "2026-12-10",
    to: "2026-12-05",
  });
  assert.equal(invalidCustom.ok, false);

  const { validateCustomDateRange } = await import("../src/lib/validation/report");
  assert.equal(validateCustomDateRange("", "2024-12-31").ok, false);
  assert.equal(validateCustomDateRange("2024-12-10", "2024-12-05").ok, false);
  assert.equal(validateCustomDateRange("2024-01-01", "2024-12-31").ok, true);
  assert.equal(validateCustomDateRange("2024-01-01", "2025-01-01").ok, false);

  const max366Custom = resolveJakartaReportRange({
    preset: "custom",
    from: "2024-01-01",
    to: "2024-12-31",
  });
  assert.equal(max366Custom.ok, true);

  const over367Custom = resolveJakartaReportRange({
    preset: "custom",
    from: "2024-01-01",
    to: "2025-01-01",
  });
  assert.equal(over367Custom.ok, false);

  // Modal dibulatkan SATU KALI per transaksi, bukan per baris
  const halfCostSum = computeTransactionReportValues({
    id: BigInt(1),
    trx_no: "TRX-TEST-1",
    source: "pos",
    sold_at: new Date(),
    subtotal: new Prisma.Decimal("15000"),
    transaction_items: [
      {
        product_id: BigInt(1),
        product_name: "P4",
        qty_kg: new Prisma.Decimal("0.25"),
        unit_cost: new Prisma.Decimal("23002"), // 0.25 * 23002 = 5750.50
        line_total: new Prisma.Decimal("7500.00"),
      },
      {
        product_id: BigInt(1),
        product_name: "P4",
        qty_kg: new Prisma.Decimal("0.25"),
        unit_cost: new Prisma.Decimal("23002"), // 0.25 * 23002 = 5750.50
        line_total: new Prisma.Decimal("7500.00"),
      },
    ],
  });
  // 5750.50 + 5750.50 = 11501.00 -> 11501 (bukan 5751 + 5751 = 11502)
  assert.equal(halfCostSum.costDec.toFixed(0), "11501");
  assert.equal(halfCostSum.grossProfitDec.toFixed(0), "3499");

  // RBAC: kasir ditolak, anonim 307/401
  assert.equal(canAccessRoute("cashier", "/admin/laporan"), false);
  assert.equal(canAccessRoute("cashier", "/api/v1/reports"), false);
  assert.equal(canAccessRoute("cashier", "/api/v1/reports/export"), false);
  assert.equal(canAccessRoute("admin", "/admin/laporan"), true);
  assert.equal(canAccessRoute("admin", "/api/v1/reports"), true);
  assert.equal(canAccessRoute("admin", "/api/v1/reports/export"), true);

  const anonPage = await proxy(new NextRequest("https://example.com/admin/laporan"));
  assert.equal(anonPage.status, 307);
  assert.equal(new URL(anonPage.headers.get("location")!).pathname, "/login");

  const { GET: reportGet } = await import("../src/app/api/v1/reports/route");
  const { GET: reportExportGet } = await import(
    "../src/app/api/v1/reports/export/route"
  );

  const anonApi = await reportGet(
    new Request("http://localhost:3000/api/v1/reports"),
  );
  assert.equal(anonApi.status, 401);

  const anonExport = await reportExportGet(
    new Request("http://localhost:3000/api/v1/reports/export"),
  );
  assert.equal(anonExport.status, 401);
});

test("agregasi diagram harian & bulanan (batas tengah malam, pergantian bulan WIB, dan laba kotor negatif)", async () => {
  process.env.DATABASE_URL ??= "postgresql://user:pass@localhost:5432/db";
  process.env.SESSION_SECRET ??= "test-session-secret-at-least-32-chars-long";

  const {
    aggregateDailySalesBuckets,
    aggregateMonthlySalesBuckets,
  } = await import("../src/lib/reports");
  const {
    computeBarChartLayout,
    formatCompactRupiahAxis,
  } = await import("../src/lib/report-chart-layout");

  const sampleRows = [
    // 30 Juni 2024 23:59 WIB (16:59 UTC) -> hari 2024-06-30, bulan 2024-06
    {
      id: BigInt(101),
      trx_no: "ZZ-1",
      source: "pos",
      sold_at: new Date("2024-06-30T23:59:00+07:00"),
      subtotal: new Prisma.Decimal("30000"),
      transaction_items: [
        {
          product_id: BigInt(1),
          product_name: "P1",
          qty_kg: new Prisma.Decimal("1.00"),
          unit_cost: new Prisma.Decimal("24000"),
          line_total: new Prisma.Decimal("30000.00"),
        },
      ],
    },
    // 1 Juli 2024 00:01 WIB (30 Juni 2024 17:01 UTC!) -> hari 2024-07-01, bulan 2024-07, laba negatif -5.000
    {
      id: BigInt(102),
      trx_no: "ZZ-2",
      source: "online",
      sold_at: new Date("2024-07-01T00:01:00+07:00"),
      subtotal: new Prisma.Decimal("20000"),
      transaction_items: [
        {
          product_id: BigInt(1),
          product_name: "P1",
          qty_kg: new Prisma.Decimal("1.00"),
          unit_cost: new Prisma.Decimal("25000"),
          line_total: new Prisma.Decimal("20000.00"),
        },
      ],
    },
  ];

  const daily = aggregateDailySalesBuckets({
    rows: sampleRows,
    fromYmd: "2024-06-29",
    toYmd: "2024-07-02",
  });
  assert.equal(daily.length, 4);
  assert.equal(daily[0].key, "2024-06-29");
  assert.equal(daily[0].revenue, "0");
  assert.equal(daily[1].key, "2024-06-30");
  assert.equal(daily[1].revenue, "30000");
  assert.equal(daily[1].grossProfit, "6000");
  assert.equal(daily[2].key, "2024-07-01");
  assert.equal(daily[2].revenue, "20000");
  assert.equal(daily[2].grossProfit, "-5000");
  assert.equal(daily[3].key, "2024-07-02");
  assert.equal(daily[3].revenue, "0");

  const monthly = aggregateMonthlySalesBuckets({
    rows: sampleRows,
    endYm: "2024-07",
    monthsCount: 12,
  });
  assert.equal(monthly.length, 12);
  assert.equal(monthly[0].key, "2023-08");
  assert.equal(monthly[10].key, "2024-06");
  assert.equal(monthly[10].revenue, "30000");
  assert.equal(monthly[10].grossProfit, "6000");
  assert.equal(monthly[11].key, "2024-07");
  assert.equal(monthly[11].revenue, "20000");
  assert.equal(monthly[11].grossProfit, "-5000");

  // Skala SVG menangani laba negatif ke bawah dari garis nol (tidak dipotong)
  const negLayout = computeBarChartLayout(daily);
  assert.equal(negLayout.hasData, true);
  assert.ok(negLayout.axisMin < 0);
  assert.ok(negLayout.zeroY < negLayout.plotBottom);
  const july1Group = negLayout.groups[2];
  assert.equal(july1Group.profitBar.value, -5000);
  assert.equal(july1Group.profitBar.y, negLayout.zeroY);
  assert.ok(july1Group.profitBar.height > 0);
  assert.ok(
    july1Group.profitBar.y + july1Group.profitBar.height <= negLayout.plotBottom + 0.01,
  );

  // Label 30 hari tiap 5 hari, format sumbu Y ringkas, dan keadaan kosong
  const thirtyDays = aggregateDailySalesBuckets({
    rows: sampleRows,
    fromYmd: "2024-06-05",
    toYmd: "2024-07-04",
  });
  assert.equal(thirtyDays.length, 30);
  const thirtyLayout = computeBarChartLayout(thirtyDays);
  assert.deepEqual(
    thirtyLayout.groups
      .map((g, idx) => (g.showXLabel ? idx : -1))
      .filter((idx) => idx !== -1),
    [0, 5, 10, 15, 20, 25],
  );

  assert.equal(formatCompactRupiahAxis(0), "Rp0");
  assert.equal(formatCompactRupiahAxis(500000), "Rp500 rb");
  assert.equal(formatCompactRupiahAxis(999990), "Rp1 jt");
  assert.equal(formatCompactRupiahAxis(-999990), "-Rp1 jt");
  assert.equal(formatCompactRupiahAxis(1200000), "Rp1,2 jt");
  assert.equal(formatCompactRupiahAxis(-250000), "-Rp250 rb");

  assert.equal(computeBarChartLayout([]).hasData, false);

  const emptyLayout = computeBarChartLayout(
    aggregateDailySalesBuckets({
      rows: [],
      fromYmd: "2024-06-01",
      toYmd: "2024-06-05",
    }),
  );
  assert.equal(emptyLayout.hasData, true);
  assert.equal(emptyLayout.hasNonZeroValues, false);
  assert.equal(emptyLayout.axisMin, 0);
  assert.equal(emptyLayout.axisMax, 100000);
  assert.equal(emptyLayout.zeroY, emptyLayout.plotBottom);
  assert.equal(emptyLayout.yTicks.length, 5);
});

describe("integrasi DB Neon: AC-17.1, AC-18.1, batas WIB, pembulatan K16, Excel .xlsx, dan pembersihan ZZ-TEST-", () => {
  const TEST_COUNTER_SCOPE = "ZZ-TEST-report";
  const createdMovementIds: bigint[] = [];
  const createdHistoryIds: bigint[] = [];
  const createdPaymentIds: bigint[] = [];
  const createdOrderIds: bigint[] = [];
  const createdTransactionItemIds: bigint[] = [];
  const createdTransactionIds: bigint[] = [];
  const createdStockProductIds: bigint[] = [];
  const createdProductIds: bigint[] = [];

  async function createReportProduct(params: {
    suffix: string;
    pricePerKg: string;
    costPerKg: string;
    qtyKg: string;
  }) {
    const { prisma } = await import("../src/lib/db");
    const product = await prisma.$transaction(
      async (tx) => {
        const p = await tx.products.create({
          data: {
            name: `ZZ-TEST-LAP-${params.suffix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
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

  async function nextTestTrxNo(prefix: string): Promise<string> {
    const { prisma } = await import("../src/lib/db");
    const rows = await prisma.$queryRaw<{ ymd: string; last_no: number }[]>`
      INSERT INTO daily_counters (scope, day, last_no)
      VALUES (${TEST_COUNTER_SCOPE}, (now() AT TIME ZONE 'Asia/Jakarta')::date, 1)
      ON CONFLICT (scope, day)
      DO UPDATE SET last_no = daily_counters.last_no + 1
      RETURNING to_char(day, 'YYYYMMDD') AS ymd, last_no
    `;
    return `${prefix}-${rows[0].ymd}-${String(rows[0].last_no).padStart(4, "0")}-${Math.floor(Math.random() * 1000)}`;
  }

  async function insertPosTransactionRecord(params: {
    status: "completed" | "void";
    soldAt: Date | null;
    subtotal: string;
    items: Array<{
      productId: bigint;
      productName: string;
      qtyKg: string;
      unitPrice: string;
      unitCost: string;
      lineTotal: string;
    }>;
  }) {
    const { prisma } = await import("../src/lib/db");
    const trxNo = await nextTestTrxNo("ZZ-TEST-TRX");
    const created = await prisma.$transaction(async (tx) => {
      const trx = await tx.transactions.create({
        data: {
          trx_no: trxNo,
          source: "pos",
          status: params.status,
          sold_at: params.soldAt,
          subtotal: new Prisma.Decimal(params.subtotal),
          shipping_fee: new Prisma.Decimal("0"),
          total: new Prisma.Decimal(params.subtotal),
          paid_amount: new Prisma.Decimal(params.subtotal),
          change_amount: new Prisma.Decimal("0"),
          void_reason: params.status === "void" ? "ZZ-TEST Void" : null,
          cashier_id: null,
        },
      });
      for (const item of params.items) {
        const ti = await tx.transaction_items.create({
          data: {
            transaction_id: trx.id,
            product_id: item.productId,
            product_name: item.productName,
            qty_kg: new Prisma.Decimal(item.qtyKg),
            unit_price: new Prisma.Decimal(item.unitPrice),
            unit_cost: new Prisma.Decimal(item.unitCost),
            line_total: new Prisma.Decimal(item.lineTotal),
          },
        });
        createdTransactionItemIds.push(ti.id);
      }
      return trx;
    }, { maxWait: 10000, timeout: 15000 });
    createdTransactionIds.push(created.id);
    return created;
  }

  async function insertOnlineTransactionRecord(params: {
    orderStatus:
      | "pending_payment"
      | "paid"
      | "processing"
      | "ready"
      | "completed"
      | "cancelled"
      | "expired";
    createdAt: Date;
    soldAt: Date | null;
    subtotal: string;
    shippingFee: string;
    items: Array<{
      productId: bigint;
      productName: string;
      qtyKg: string;
      unitPrice: string;
      unitCost: string;
      lineTotal: string;
    }>;
  }) {
    const { prisma } = await import("../src/lib/db");
    const orderNo = await nextTestTrxNo("ZZ-TEST-TLR");
    const trxStatus =
      params.orderStatus === "completed"
        ? "completed"
        : params.orderStatus === "cancelled" || params.orderStatus === "expired"
          ? "void"
          : "pending";
    const totalStr = new Decimal(params.subtotal)
      .plus(params.shippingFee)
      .toFixed(0);

    const created = await prisma.$transaction(async (tx) => {
      const trx = await tx.transactions.create({
        data: {
          trx_no: orderNo,
          source: "online",
          status: trxStatus,
          sold_at: params.soldAt,
          subtotal: new Prisma.Decimal(params.subtotal),
          shipping_fee: new Prisma.Decimal(params.shippingFee),
          total: new Prisma.Decimal(totalStr),
          created_at: params.createdAt,
        },
      });
      for (const item of params.items) {
        const ti = await tx.transaction_items.create({
          data: {
            transaction_id: trx.id,
            product_id: item.productId,
            product_name: item.productName,
            qty_kg: new Prisma.Decimal(item.qtyKg),
            unit_price: new Prisma.Decimal(item.unitPrice),
            unit_cost: new Prisma.Decimal(item.unitCost),
            line_total: new Prisma.Decimal(item.lineTotal),
          },
        });
        createdTransactionItemIds.push(ti.id);
      }
      const ord = await tx.online_orders.create({
        data: {
          transaction_id: trx.id,
          order_no: orderNo,
          status: params.orderStatus,
          fulfillment: "delivery",
          customer_name: "ZZ-TEST Pembeli",
          customer_phone: "628123456999",
          ship_recipient: "ZZ-TEST Pembeli",
          ship_address: "Jl. Purwodadi No. 1",
          pay_before: new Date(params.createdAt.getTime() + 86_400_000),
          created_at: params.createdAt,
        },
      });
      const pay = await tx.payments.create({
        data: {
          transaction_id: trx.id,
          method: "cod",
          amount: new Prisma.Decimal(totalStr),
          status: params.orderStatus === "completed" ? "paid" : "pending",
          paid_at: params.orderStatus === "completed" ? params.soldAt : null,
        },
      });
      const hist = await tx.order_status_history.create({
        data: {
          order_id: ord.id,
          from_status: null,
          to_status: params.orderStatus,
          actor_type: "customer",
        },
      });
      createdOrderIds.push(ord.id);
      createdPaymentIds.push(pay.id);
      createdHistoryIds.push(hist.id);
      return { trx, ord };
    }, { maxWait: 10000, timeout: 15000 });
    createdTransactionIds.push(created.trx.id);
    return created;
  }

  async function cleanupByRecordedIds() {
    const { prisma } = await import("../src/lib/db");
    if (createdTransactionIds.length > 0) {
      const movs = await prisma.stock_movements.findMany({
        where: { ref_id: { in: createdTransactionIds } },
        select: { id: true },
      });
      for (const m of movs) {
        if (!createdMovementIds.includes(m.id)) createdMovementIds.push(m.id);
      }
    }
    if (createdOrderIds.length > 0) {
      const hists = await prisma.order_status_history.findMany({
        where: { order_id: { in: createdOrderIds } },
        select: { id: true },
      });
      for (const h of hists) {
        if (!createdHistoryIds.includes(h.id)) createdHistoryIds.push(h.id);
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

  test("AC-17.1 & AC-18.1: tepat 3 penjualan sah (3,50 kg, laba kotor 18.500), pending/void/cancelled/expired tidak masuk, dan ongkir tidak dihitung", async () => {
    const { getSalesReport } = await import("../src/lib/reports");

    const p1 = await createReportProduct({
      suffix: "P1",
      pricePerKg: "28000",
      costPerKg: "24000",
      qtyKg: "20.00",
    });
    const p2 = await createReportProduct({
      suffix: "P2",
      pricePerKg: "55000",
      costPerKg: "48000",
      qtyKg: "10.00",
    });
    const p3 = await createReportProduct({
      suffix: "P3",
      pricePerKg: "38500",
      costPerKg: "33000",
      qtyKg: "10.00",
    });

    const saleDay = new Date("2024-05-10T10:00:00+07:00");
    const onlineCreatedDay = new Date("2024-05-08T10:00:00+07:00");

    // T1: Kasir selesai P1 1,00 kg -> pendapatan 28.000, modal 24.000, laba kotor 4.000
    await insertPosTransactionRecord({
      status: "completed",
      soldAt: new Date("2024-05-10T09:00:00+07:00"),
      subtotal: "28000",
      items: [
        {
          productId: p1.id,
          productName: p1.name,
          qtyKg: "1.00",
          unitPrice: "28000",
          unitCost: "24000",
          lineTotal: "28000.00",
        },
      ],
    });

    // T2: Kasir selesai P2 0,50 kg -> pendapatan 27.500, modal 24.000, laba kotor 3.500
    await insertPosTransactionRecord({
      status: "completed",
      soldAt: new Date("2024-05-10T11:00:00+07:00"),
      subtotal: "27500",
      items: [
        {
          productId: p2.id,
          productName: p2.name,
          qtyKg: "0.50",
          unitPrice: "55000",
          unitCost: "48000",
          lineTotal: "27500.00",
        },
      ],
    });

    // T3: Kasir void P1 3,00 kg -> TIDAK dihitung
    await insertPosTransactionRecord({
      status: "void",
      soldAt: null,
      subtotal: "84000",
      items: [
        {
          productId: p1.id,
          productName: p1.name,
          qtyKg: "3.00",
          unitPrice: "28000",
          unitCost: "24000",
          lineTotal: "84000.00",
        },
      ],
    });

    // O1: Online Selesai dibuat 8 Mei, Selesai 10 Mei, P3 2,00 kg + ongkir 8.000 -> pendapatan 77.000, modal 66.000, laba kotor 11.000
    await insertOnlineTransactionRecord({
      orderStatus: "completed",
      createdAt: onlineCreatedDay,
      soldAt: new Date("2024-05-10T14:00:00+07:00"),
      subtotal: "77000",
      shippingFee: "8000",
      items: [
        {
          productId: p3.id,
          productName: p3.name,
          qtyKg: "2.00",
          unitPrice: "38500",
          unitCost: "33000",
          lineTotal: "77000.00",
        },
      ],
    });

    // O2..O7: non-Selesai -> TIDAK dihitung
    for (const nonCompletedStatus of [
      "pending_payment",
      "paid",
      "processing",
      "ready",
      "cancelled",
      "expired",
    ] as const) {
      await insertOnlineTransactionRecord({
        orderStatus: nonCompletedStatus,
        createdAt: saleDay,
        soldAt: null,
        subtotal: "28000",
        shippingFee: "0",
        items: [
          {
            productId: p1.id,
            productName: p1.name,
            qtyKg: "1.00",
            unitPrice: "28000",
            unitCost: "24000",
            lineTotal: "28000.00",
          },
        ],
      });
    }

    const rangeMay10 = resolveJakartaReportRange({
      preset: "custom",
      from: "2024-05-10",
      to: "2024-05-10",
    });
    assert.equal(rangeMay10.ok, true);
    if (!rangeMay10.ok) return;

    const reportAll = await getSalesReport({
      range: rangeMay10.range,
      source: "all",
      page: 1,
    });

    assert.equal(reportAll.summary.transactionCount, 3);
    assert.equal(reportAll.summary.totalQtyKg, "3.50");
    assert.equal(reportAll.summary.revenue, "132500");
    assert.equal(reportAll.summary.cost, "114000");
    assert.equal(reportAll.summary.grossProfit, "18500");
    assert.equal(reportAll.summary.roundingDiff, "0.00");

    assert.equal(reportAll.summary.bySource.pos.transactionCount, 2);
    assert.equal(reportAll.summary.bySource.pos.grossProfit, "7500");
    assert.equal(reportAll.summary.bySource.online.transactionCount, 1);
    assert.equal(reportAll.summary.bySource.online.revenue, "77000");
    assert.equal(reportAll.summary.bySource.online.grossProfit, "11000");

    // Filter sumber Kasir vs Online
    const reportPos = await getSalesReport({
      range: rangeMay10.range,
      source: "pos",
      page: 1,
    });
    assert.equal(reportPos.summary.transactionCount, 2);

    const reportOnline = await getSalesReport({
      range: rangeMay10.range,
      source: "online",
      page: 1,
    });
    assert.equal(reportOnline.summary.transactionCount, 1);

    // Pesanan O1 dibuat 8 Mei tidak tampil pada 8 Mei (karena Selesai 10 Mei)
    const rangeMay8 = resolveJakartaReportRange({
      preset: "custom",
      from: "2024-05-08",
      to: "2024-05-08",
    });
    assert.equal(rangeMay8.ok, true);
    if (rangeMay8.ok) {
      const reportMay8 = await getSalesReport({
        range: rangeMay8.range,
        source: "all",
        page: 1,
      });
      assert.equal(reportMay8.summary.transactionCount, 0);
    }
  });

  test("pesanan online baru masuk laporan setelah Selesai oleh admin", async () => {
    const { prisma } = await import("../src/lib/db");
    const { createOnlineOrder } = await import("../src/lib/orders");
    const { applyAdminOrderAction } = await import("../src/lib/admin-orders");
    const { getSalesReport } = await import("../src/lib/reports");

    const product = await createReportProduct({
      suffix: "OnlineComplete",
      pricePerKg: "30000",
      costPerKg: "24000",
      qtyKg: "5.00",
    });

    const orderRes = await createOnlineOrder(
      {
        items: [{ productId: product.id, qtyKg: "1.00" }],
        customerName: "ZZ-TEST LapOnline",
        customerPhone: "081234500777",
        shipAddress: "Jl. Purwodadi Laporan No. 1",
        customerNote: null,
        paymentMethod: "cod",
      },
      { counterScope: TEST_COUNTER_SCOPE },
    );
    assert.equal(orderRes.kind, "ok");
    if (orderRes.kind !== "ok") return;

    const orderRow = await prisma.online_orders.findUniqueOrThrow({
      where: { order_no: orderRes.order.orderNo },
    });
    createdOrderIds.push(orderRow.id);
    createdTransactionIds.push(orderRow.transaction_id);
    const items = await prisma.transaction_items.findMany({
      where: { transaction_id: orderRow.transaction_id },
      select: { id: true },
    });
    for (const i of items) createdTransactionItemIds.push(i.id);
    const pays = await prisma.payments.findMany({
      where: { transaction_id: orderRow.transaction_id },
      select: { id: true },
    });
    for (const p of pays) createdPaymentIds.push(p.id);

    const todayRange = resolveJakartaReportRange({ preset: "today" });
    assert.equal(todayRange.ok, true);
    if (!todayRange.ok) return;

    const beforeComplete = await getSalesReport({
      range: todayRange.range,
      source: "online",
      page: 1,
      includeAllTransactions: true,
    });
    assert.equal(
      beforeComplete.transactions.items.some(
        (t) => t.trxNo === orderRes.order.orderNo,
      ),
      false,
    );

    assert.equal(
      (
        await applyAdminOrderAction({
          orderId: orderRow.id,
          action: "process",
          actorUserId: null,
        })
      ).kind,
      "ok",
    );
    assert.equal(
      (
        await applyAdminOrderAction({
          orderId: orderRow.id,
          action: "ready",
          actorUserId: null,
        })
      ).kind,
      "ok",
    );
    assert.equal(
      (
        await applyAdminOrderAction({
          orderId: orderRow.id,
          action: "complete",
          actorUserId: null,
        })
      ).kind,
      "ok",
    );

    const afterComplete = await getSalesReport({
      range: todayRange.range,
      source: "online",
      page: 1,
      includeAllTransactions: true,
    });
    assert.equal(
      afterComplete.transactions.items.some(
        (t) => t.trxNo === orderRes.order.orderNo,
      ),
      true,
    );
  });

  test("pembulatan K16 dua baris P4 0,25 kg dan selisih pembulatan pada ringkasan per produk", async () => {
    const { getSalesReport } = await import("../src/lib/reports");
    const { buildSalesReportExcelBuffer } = await import(
      "../src/lib/reports-excel"
    );

    const p4 = await createReportProduct({
      suffix: "P4",
      pricePerKg: "27250",
      costPerKg: "23000",
      qtyKg: "10.00",
    });

    // K16: 2 baris P4 0,25 kg -> total 13.625, modal 11.500, laba kotor 2.125, selisih pembulatan 0,00
    await insertPosTransactionRecord({
      status: "completed",
      soldAt: new Date("2024-07-01T12:00:00+07:00"),
      subtotal: "13625",
      items: [
        {
          productId: p4.id,
          productName: p4.name,
          qtyKg: "0.25",
          unitPrice: "27250",
          unitCost: "23000",
          lineTotal: "6812.50",
        },
        {
          productId: p4.id,
          productName: p4.name,
          qtyKg: "0.25",
          unitPrice: "27250",
          unitCost: "23000",
          lineTotal: "6812.50",
        },
      ],
    });

    const rangeK16 = resolveJakartaReportRange({
      preset: "custom",
      from: "2024-07-01",
      to: "2024-07-01",
    });
    assert.equal(rangeK16.ok, true);
    if (!rangeK16.ok) return;

    const reportK16 = await getSalesReport({
      range: rangeK16.range,
      source: "all",
      page: 1,
    });
    assert.equal(reportK16.summary.revenue, "13625");
    assert.equal(reportK16.summary.cost, "11500");
    assert.equal(reportK16.summary.grossProfit, "2125");
    assert.equal(reportK16.summary.productsRevenueSum, "13625.00");
    assert.equal(reportK16.summary.roundingDiff, "0.00");
    assert.equal(reportK16.products.length, 1);
    assert.equal(reportK16.products[0].revenue, "13625.00");

    // K09 pada 2024-07-02: 1 baris P4 0,25 kg -> subtotal 6813, line_total 6812.50 -> selisih pembulatan +0.50
    await insertPosTransactionRecord({
      status: "completed",
      soldAt: new Date("2024-07-02T12:00:00+07:00"),
      subtotal: "6813",
      items: [
        {
          productId: p4.id,
          productName: p4.name,
          qtyKg: "0.25",
          unitPrice: "27250",
          unitCost: "23000",
          lineTotal: "6812.50",
        },
      ],
    });

    const rangeBoth = resolveJakartaReportRange({
      preset: "custom",
      from: "2024-07-01",
      to: "2024-07-02",
    });
    assert.equal(rangeBoth.ok, true);
    if (!rangeBoth.ok) return;

    const reportBoth = await getSalesReport({
      range: rangeBoth.range,
      source: "all",
      page: 1,
      includeAllTransactions: true,
    });
    assert.equal(reportBoth.summary.revenue, "20438");
    assert.equal(reportBoth.summary.productsRevenueSum, "20437.50");
    assert.equal(reportBoth.summary.roundingDiff, "0.50");
    assert.equal(reportBoth.summary.costRoundingDiff, "0.00");
    assert.equal(reportBoth.summary.grossProfitRoundingDiff, "0.50");

    // Cek baris "Selisih pembulatan" di lembar Ringkasan Excel (pendapatan, modal, laba kotor)
    const xlsxBuf = await buildSalesReportExcelBuffer(reportBoth);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxBuf as unknown as ArrayBuffer);
    const ringkasan = wb.getWorksheet("Ringkasan");
    assert.ok(ringkasan);

    let foundRoundingRow = false;
    ringkasan.eachRow((row) => {
      if (row.getCell(1).value === "Selisih pembulatan") {
        foundRoundingRow = true;
        assert.equal(row.getCell(3).value, 0.5);
        assert.equal(row.getCell(4).value, 0);
        assert.equal(row.getCell(5).value, 0.5);
      }
    });
    assert.equal(foundRoundingRow, true);

    // 2024-07-03: dua baris P4 0,25 kg dengan unit_cost 23001 -> modal per baris 5750.25 + 5750.25 = 11500.50
    // dibulatkan SATU KALI -> 11501, sehingga selisih pembulatan modal = +0.50 dan laba kotor = -0.50
    await insertPosTransactionRecord({
      status: "completed",
      soldAt: new Date("2024-07-03T12:00:00+07:00"),
      subtotal: "13625",
      items: [
        {
          productId: p4.id,
          productName: p4.name,
          qtyKg: "0.25",
          unitPrice: "27250",
          unitCost: "23001",
          lineTotal: "6812.50",
        },
        {
          productId: p4.id,
          productName: p4.name,
          qtyKg: "0.25",
          unitPrice: "27250",
          unitCost: "23001",
          lineTotal: "6812.50",
        },
      ],
    });

    const rangeCostDiff = resolveJakartaReportRange({
      preset: "custom",
      from: "2024-07-03",
      to: "2024-07-03",
    });
    assert.equal(rangeCostDiff.ok, true);
    if (!rangeCostDiff.ok) return;

    const reportCostDiff = await getSalesReport({
      range: rangeCostDiff.range,
      source: "all",
      page: 1,
    });
    assert.equal(reportCostDiff.summary.revenue, "13625");
    assert.equal(reportCostDiff.summary.cost, "11501");
    assert.equal(reportCostDiff.summary.grossProfit, "2124");
    assert.equal(reportCostDiff.summary.roundingDiff, "0.00");
    assert.equal(reportCostDiff.summary.productsCostSum, "11500.50");
    assert.equal(reportCostDiff.summary.costRoundingDiff, "0.50");
    assert.equal(reportCostDiff.summary.productsGrossProfitSum, "2124.50");
    assert.equal(reportCostDiff.summary.grossProfitRoundingDiff, "-0.50");

    const xlsxCostDiffBuf = await buildSalesReportExcelBuffer(reportCostDiff);
    const wbCostDiff = new ExcelJS.Workbook();
    await wbCostDiff.xlsx.load(xlsxCostDiffBuf as unknown as ArrayBuffer);
    const ringkasanCostDiff = wbCostDiff.getWorksheet("Ringkasan");
    assert.ok(ringkasanCostDiff);

    let foundCostDiffRow = false;
    ringkasanCostDiff.eachRow((row) => {
      if (row.getCell(1).value === "Selisih pembulatan") {
        foundCostDiffRow = true;
        assert.equal(row.getCell(3).value, 0);
        assert.equal(row.getCell(4).value, 0.5);
        assert.equal(row.getCell(5).value, -0.5);
      }
    });
    assert.equal(foundCostDiffRow, true);
  });

  test("transaksi 23:59 WIB dan 00:01 WIB jatuh ke hari berbeda dan ekspor .xlsx via API valid serta menolak kasir (403)", async () => {
    const { prisma } = await import("../src/lib/db");
    const { getSalesReport } = await import("../src/lib/reports");
    const { GET: reportExportGet } = await import(
      "../src/app/api/v1/reports/export/route"
    );

    const p1 = await createReportProduct({
      suffix: "WIB",
      pricePerKg: "28000",
      costPerKg: "24000",
      qtyKg: "10.00",
    });

    const lateWib = new Date("2024-06-15T23:59:00+07:00"); // 16:59 UTC
    const earlyWib = new Date("2024-06-16T00:01:00+07:00"); // 17:01 UTC (hari UTC yang sama 15 Jun!)

    const trxLate = await insertPosTransactionRecord({
      status: "completed",
      soldAt: lateWib,
      subtotal: "28000",
      items: [
        {
          productId: p1.id,
          productName: p1.name,
          qtyKg: "1.00",
          unitPrice: "28000",
          unitCost: "24000",
          lineTotal: "28000.00",
        },
      ],
    });
    const trxEarly = await insertPosTransactionRecord({
      status: "completed",
      soldAt: earlyWib,
      subtotal: "56000",
      items: [
        {
          productId: p1.id,
          productName: p1.name,
          qtyKg: "2.00",
          unitPrice: "28000",
          unitCost: "24000",
          lineTotal: "56000.00",
        },
      ],
    });

    const r15 = resolveJakartaReportRange({
      preset: "custom",
      from: "2024-06-15",
      to: "2024-06-15",
    });
    const r16 = resolveJakartaReportRange({
      preset: "custom",
      from: "2024-06-16",
      to: "2024-06-16",
    });
    assert.equal(r15.ok && r16.ok, true);
    if (!r15.ok || !r16.ok) return;

    const rep15 = await getSalesReport({
      range: r15.range,
      source: "all",
      page: 1,
    });
    assert.equal(rep15.summary.transactionCount, 1);
    assert.equal(rep15.transactions.items[0].trxNo, trxLate.trx_no);
    assert.equal(rep15.transactions.items[0].jakartaDateYmd, "2024-06-15");
    assert.equal(rep15.transactions.items[0].jakartaTimeWib, "23:59 WIB");

    const rep16 = await getSalesReport({
      range: r16.range,
      source: "all",
      page: 1,
    });
    assert.equal(rep16.summary.transactionCount, 1);
    assert.equal(rep16.transactions.items[0].trxNo, trxEarly.trx_no);
    assert.equal(rep16.transactions.items[0].jakartaDateYmd, "2024-06-16");
    assert.equal(rep16.transactions.items[0].jakartaTimeWib, "00:01 WIB");

    const cashierUser = await prisma.users.findFirst({
      where: { role: "cashier", is_active: true },
      select: { id: true },
    });
    if (cashierUser) {
      const cashierToken = await signSessionToken({
        id: cashierUser.id,
        role: "cashier",
      });
      const cashierExportRes = await reportExportGet(
        new Request(
          "http://localhost:3000/api/v1/reports/export?period=custom&from=2024-06-15&to=2024-06-16",
          {
            headers: {
              cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(cashierToken)}`,
            },
          },
        ),
      );
      assert.equal(cashierExportRes.status, 403);
    }

    const adminUser = await prisma.users.findFirst({
      where: { role: "admin", is_active: true },
      select: { id: true },
    });
    if (adminUser) {
      const adminToken = await signSessionToken({
        id: adminUser.id,
        role: "admin",
      });
      const exportRes = await reportExportGet(
        new Request(
          "http://localhost:3000/api/v1/reports/export?period=custom&from=2024-06-15&to=2024-06-16&source=all",
          {
            headers: {
              cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(adminToken)}`,
            },
          },
        ),
      );
      assert.equal(exportRes.status, 200);
      assert.equal(
        exportRes.headers.get("content-type"),
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      const todayYmd = getJakartaDateTimeParts(new Date()).ymd;
      assert.equal(
        exportRes.headers.get("content-disposition"),
        `attachment; filename="laporan-penjualan-${todayYmd}.xlsx"`,
      );

      const bytes = await exportRes.arrayBuffer();
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(bytes);

      const ringkasan = wb.getWorksheet("Ringkasan");
      const rincian = wb.getWorksheet("Rincian");
      assert.ok(ringkasan);
      assert.ok(rincian);

      // Baris 1 header tebal, baris 2 (00:01 WIB 2024-06-16), baris 3 (23:59 WIB 2024-06-15)
      assert.equal(rincian.getRow(1).getCell(1).font?.bold, true);

      const row2 = rincian.getRow(2);
      const row3 = rincian.getRow(3);

      assert.ok(row2.getCell(1).value instanceof Date);
      assert.equal(
        (row2.getCell(1).value as Date).toISOString().slice(0, 10),
        "2024-06-16",
      );
      assert.equal(row2.getCell(2).value, "00:01 WIB");
      assert.equal(row2.getCell(3).value, trxEarly.trx_no);
      assert.equal(typeof row2.getCell(5).value, "number");
      assert.equal(row2.getCell(5).value, 2);
      assert.equal(typeof row2.getCell(6).value, "number");
      assert.equal(row2.getCell(6).value, 56000);
      assert.equal(typeof row2.getCell(7).value, "number");
      assert.equal(row2.getCell(7).value, 48000);
      assert.equal(typeof row2.getCell(8).value, "number");
      assert.equal(row2.getCell(8).value, 8000);

      assert.ok(row3.getCell(1).value instanceof Date);
      assert.equal(
        (row3.getCell(1).value as Date).toISOString().slice(0, 10),
        "2024-06-15",
      );
      assert.equal(row3.getCell(2).value, "23:59 WIB");
      assert.equal(row3.getCell(3).value, trxLate.trx_no);
      assert.equal(row3.getCell(6).value, 28000);
    }
  });

  test("konsistensi grafik harian dengan ringkasan laporan (Semua, Kasir, Online) termasuk kasus laba negatif", async () => {
    const { prisma } = await import("../src/lib/db");
    const { getSalesReport } = await import("../src/lib/reports");
    const { GET: reportGet } = await import("../src/app/api/v1/reports/route");

    const p1 = await createReportProduct({
      suffix: "Kons1",
      pricePerKg: "30000",
      costPerKg: "24000",
      qtyKg: "20.00",
    });

    // 2024-08-01 Kasir +6.000
    await insertPosTransactionRecord({
      status: "completed",
      soldAt: new Date("2024-08-01T10:00:00+07:00"),
      subtotal: "30000",
      items: [
        {
          productId: p1.id,
          productName: p1.name,
          qtyKg: "1.00",
          unitPrice: "30000",
          unitCost: "24000",
          lineTotal: "30000.00",
        },
      ],
    });

    // 2024-08-02 Online +12.000
    await insertOnlineTransactionRecord({
      orderStatus: "completed",
      createdAt: new Date("2024-08-01T09:00:00+07:00"),
      soldAt: new Date("2024-08-02T14:00:00+07:00"),
      subtotal: "60000",
      shippingFee: "0",
      items: [
        {
          productId: p1.id,
          productName: p1.name,
          qtyKg: "2.00",
          unitPrice: "30000",
          unitCost: "24000",
          lineTotal: "60000.00",
        },
      ],
    });

    // 2024-08-03 Kasir jual rugi (pendapatan 20.000, modal 24.000 -> laba kotor -4.000)
    await insertPosTransactionRecord({
      status: "completed",
      soldAt: new Date("2024-08-03T16:00:00+07:00"),
      subtotal: "20000",
      items: [
        {
          productId: p1.id,
          productName: p1.name,
          qtyKg: "1.00",
          unitPrice: "20000",
          unitCost: "24000",
          lineTotal: "20000.00",
        },
      ],
    });

    // 2024-08-04 void (tidak boleh masuk)
    await insertPosTransactionRecord({
      status: "void",
      soldAt: null,
      subtotal: "30000",
      items: [
        {
          productId: p1.id,
          productName: p1.name,
          qtyKg: "1.00",
          unitPrice: "30000",
          unitCost: "24000",
          lineTotal: "30000.00",
        },
      ],
    });

    const rangeRes = resolveJakartaReportRange({
      preset: "custom",
      from: "2024-08-01",
      to: "2024-08-05",
    });
    assert.equal(rangeRes.ok, true);
    if (!rangeRes.ok) return;

    for (const source of ["all", "pos", "online"] as const) {
      const report = await getSalesReport({
        range: rangeRes.range,
        source,
        page: 1,
        includeCharts: true,
      });
      assert.ok(report.charts);
      assert.equal(report.charts.daily.followsSelectedPeriod, true);
      assert.equal(report.charts.daily.items.length, 5);
      assert.equal(report.charts.monthly.items.length, 12);

      const sumDailyRevenue = report.charts.daily.items.reduce(
        (acc, b) => acc.plus(b.revenue),
        new Decimal("0"),
      );
      const sumDailyProfit = report.charts.daily.items.reduce(
        (acc, b) => acc.plus(b.grossProfit),
        new Decimal("0"),
      );
      const sumDailyCount = report.charts.daily.items.reduce(
        (acc, b) => acc + b.transactionCount,
        0,
      );

      assert.equal(sumDailyRevenue.toFixed(0), report.summary.revenue);
      assert.equal(sumDailyProfit.toFixed(0), report.summary.grossProfit);
      assert.equal(sumDailyCount, report.summary.transactionCount);

      if (source === "all") {
        assert.equal(report.summary.revenue, "110000");
        assert.equal(report.summary.grossProfit, "14000"); // 6000 + 12000 - 4000
        assert.equal(report.charts.daily.items[2].grossProfit, "-4000");
      }
    }

    // Verifikasi GET /api/v1/reports, batas 366 vs 367 hari, dan paginasi vs ubah filter
    const { mergeReportResponse } = await import("../src/lib/reports");
    const { GET: reportExportGet } = await import(
      "../src/app/api/v1/reports/export/route"
    );
    const adminUser = await prisma.users.findFirst({
      where: { role: "admin", is_active: true },
      select: { id: true },
    });
    if (adminUser) {
      const adminToken = await signSessionToken({
        id: adminUser.id,
        role: "admin",
      });
      const adminCookieHeader = {
        cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(adminToken)}`,
      };

      const res = await reportGet(
        new Request(
          "http://localhost:3000/api/v1/reports?period=custom&from=2024-08-01&to=2024-08-05&source=all",
          { headers: adminCookieHeader },
        ),
      );
      assert.equal(res.status, 200);
      const json = (await res.json()) as {
        report: import("../src/lib/reports").SalesReportDto;
      };
      assert.equal(json.report.summary.revenue, "110000");
      assert.ok(json.report.charts);
      assert.equal(json.report.charts.daily.items.length, 5);
      assert.equal(json.report.charts.monthly.items.length, 12);

      // Pindah halaman (page=2 atau charts=0) tidak menghitung ulang charts, dan merge mempertahankan charts lama
      const resPage2 = await reportGet(
        new Request(
          "http://localhost:3000/api/v1/reports?period=custom&from=2024-08-01&to=2024-08-05&source=all&page=2&charts=0",
          { headers: adminCookieHeader },
        ),
      );
      assert.equal(resPage2.status, 200);
      const jsonPage2 = (await resPage2.json()) as {
        report: import("../src/lib/reports").SalesReportDto;
      };
      assert.equal(jsonPage2.report.charts, undefined);

      const mergedPage2 = mergeReportResponse(json.report, jsonPage2.report);
      assert.deepEqual(mergedPage2.charts, json.report.charts);
      assert.equal(mergedPage2.transactions.page, jsonPage2.report.transactions.page);

      // Mengubah filter sumber (tanpa charts=0, halaman 1) menghitung ulang charts dan memperbarui hasil merge
      const resSourcePos = await reportGet(
        new Request(
          "http://localhost:3000/api/v1/reports?period=custom&from=2024-08-01&to=2024-08-05&source=pos&page=1",
          { headers: adminCookieHeader },
        ),
      );
      assert.equal(resSourcePos.status, 200);
      const jsonSourcePos = (await resSourcePos.json()) as {
        report: import("../src/lib/reports").SalesReportDto;
      };
      assert.ok(jsonSourcePos.report.charts);
      assert.equal(jsonSourcePos.report.summary.revenue, "50000");
      assert.equal(jsonSourcePos.report.summary.grossProfit, "2000");

      const mergedAfterFilter = mergeReportResponse(mergedPage2, jsonSourcePos.report);
      assert.deepEqual(mergedAfterFilter.charts, jsonSourcePos.report.charts);

      // Batas tepat 366 hari diterima (200) & 367 hari ditolak (400) di /api/v1/reports dan /export
      const res366 = await reportGet(
        new Request(
          "http://localhost:3000/api/v1/reports?period=custom&from=2024-01-01&to=2024-12-31&source=all",
          { headers: adminCookieHeader },
        ),
      );
      assert.equal(res366.status, 200);

      const res367 = await reportGet(
        new Request(
          "http://localhost:3000/api/v1/reports?period=custom&from=2024-01-01&to=2025-01-01&source=all",
          { headers: adminCookieHeader },
        ),
      );
      assert.equal(res367.status, 400);

      const export366 = await reportExportGet(
        new Request(
          "http://localhost:3000/api/v1/reports/export?period=custom&from=2024-01-01&to=2024-12-31&source=all",
          { headers: adminCookieHeader },
        ),
      );
      assert.equal(export366.status, 200);

      const export367 = await reportExportGet(
        new Request(
          "http://localhost:3000/api/v1/reports/export?period=custom&from=2024-01-01&to=2025-01-01&source=all",
          { headers: adminCookieHeader },
        ),
      );
      assert.equal(export367.status, 400);
    }
  });
});
