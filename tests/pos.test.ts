import assert from "node:assert/strict";
import test, { after, afterEach, before, describe } from "node:test";
import Decimal from "decimal.js";
import dotenv from "dotenv";
import { NextRequest } from "next/server";
import { Prisma } from "../src/generated/prisma/client";
import { canAccessRoute } from "../src/lib/auth";
import {
  createPosTransactionSchema,
  MIN_POS_QTY_KG,
  parsePosQtyKg,
} from "../src/lib/validation/pos";
import { proxy } from "../src/proxy";

dotenv.config({ path: ".env.local" });
dotenv.config();

test("Lampiran A kasus K01 sampai K16: total pembulatan satu kali, kekurangan, dan kembalian tepat", async () => {
  const { calculatePosTotals } = await import("../src/lib/pos");

  const P1 = "28000";
  const P2 = "55000";
  const P3 = "38500";
  const P4 = "27250";

  const cases: Array<{
    id: string;
    lines: { qtyKg: string; unitPrice: string }[];
    paid: string;
    expectedTotal: string;
    expectedShortfall: string;
    expectedChange: string;
    expectedRawSum?: string;
    expectedTotalQtyKg?: string;
  }> = [
    { id: "K01", lines: [{ qtyKg: "1.00", unitPrice: P1 }], paid: "30000", expectedTotal: "28000", expectedShortfall: "0", expectedChange: "2000" },
    { id: "K02", lines: [{ qtyKg: "0.25", unitPrice: P1 }], paid: "7000", expectedTotal: "7000", expectedShortfall: "0", expectedChange: "0" },
    { id: "K03", lines: [{ qtyKg: "0.50", unitPrice: P1 }], paid: "10000", expectedTotal: "14000", expectedShortfall: "4000", expectedChange: "0" },
    { id: "K04", lines: [{ qtyKg: "2.25", unitPrice: P1 }], paid: "100000", expectedTotal: "63000", expectedShortfall: "0", expectedChange: "37000" },
    { id: "K05", lines: [{ qtyKg: "0.75", unitPrice: P2 }], paid: "50000", expectedTotal: "41250", expectedShortfall: "0", expectedChange: "8750" },
    { id: "K06", lines: [{ qtyKg: "1.50", unitPrice: P3 }], paid: "60000", expectedTotal: "57750", expectedShortfall: "0", expectedChange: "2250" },
    { id: "K07", lines: [{ qtyKg: "1.00", unitPrice: P1 }, { qtyKg: "0.50", unitPrice: P2 }], paid: "50000", expectedTotal: "55500", expectedShortfall: "5500", expectedChange: "0" },
    { id: "K08", lines: [{ qtyKg: "2.00", unitPrice: P1 }, { qtyKg: "1.25", unitPrice: P2 }, { qtyKg: "0.75", unitPrice: P3 }], paid: "160000", expectedTotal: "153625", expectedShortfall: "0", expectedChange: "6375", expectedTotalQtyKg: "4.00" },
    { id: "K09", lines: [{ qtyKg: "0.25", unitPrice: P4 }], paid: "10000", expectedTotal: "6813", expectedShortfall: "0", expectedChange: "3187", expectedRawSum: "6812.50" },
    { id: "K10", lines: [{ qtyKg: "0.75", unitPrice: P4 }], paid: "20000", expectedTotal: "20438", expectedShortfall: "438", expectedChange: "0", expectedRawSum: "20437.50" },
    { id: "K11", lines: [{ qtyKg: "0.25", unitPrice: P4 }, { qtyKg: "0.25", unitPrice: P1 }], paid: "14000", expectedTotal: "13813", expectedShortfall: "0", expectedChange: "187", expectedRawSum: "13812.50" },
    { id: "K12", lines: [{ qtyKg: "0.25", unitPrice: P2 }], paid: "13749", expectedTotal: "13750", expectedShortfall: "1", expectedChange: "0" },
    { id: "K13", lines: [{ qtyKg: "0.25", unitPrice: P3 }], paid: "10000", expectedTotal: "9625", expectedShortfall: "0", expectedChange: "375" },
    { id: "K14", lines: [{ qtyKg: "10.00", unitPrice: P1 }], paid: "300000", expectedTotal: "280000", expectedShortfall: "0", expectedChange: "20000" },
    { id: "K15", lines: [{ qtyKg: "2.50", unitPrice: P3 }, { qtyKg: "0.25", unitPrice: P2 }], paid: "110000", expectedTotal: "110000", expectedShortfall: "0", expectedChange: "0" },
    { id: "K16", lines: [{ qtyKg: "0.25", unitPrice: P4 }, { qtyKg: "0.25", unitPrice: P4 }], paid: "14000", expectedTotal: "13625", expectedShortfall: "0", expectedChange: "375", expectedRawSum: "13625.00" },
  ];

  for (const c of cases) {
    const res = calculatePosTotals(c.lines, c.paid);
    assert.equal(res.total, c.expectedTotal, `${c.id} total`);
    assert.equal(res.subtotal, c.expectedTotal, `${c.id} subtotal`);
    assert.equal(res.shortfall, c.expectedShortfall, `${c.id} shortfall`);
    assert.equal(res.change, c.expectedChange, `${c.id} change`);
    if (c.expectedRawSum) {
      assert.equal(res.rawSum, c.expectedRawSum, `${c.id} rawSum`);
    }
    if (c.expectedTotalQtyKg) {
      assert.equal(res.totalQtyKg, c.expectedTotalQtyKg, `${c.id} totalQtyKg`);
    }
  }
});

test("validasi POS menerima min 0,01 kg, mengabaikan harga dari klien, dan menegakkan akses kasir/admin + Origin 403", async () => {
  process.env.DATABASE_URL ??= "postgresql://user:pass@localhost:5432/db";
  process.env.SESSION_SECRET ??= "test-session-secret-at-least-32-chars-long";

  assert.equal(MIN_POS_QTY_KG, "0.01");
  assert.equal(parsePosQtyKg("0,01"), "0.01");
  assert.equal(parsePosQtyKg("0,25"), "0.25");
  assert.equal(parsePosQtyKg("2,5"), "2.50");
  assert.equal(parsePosQtyKg("0"), null);
  assert.equal(parsePosQtyKg("0,00"), null);
  assert.equal(parsePosQtyKg("-0,25"), null);
  assert.equal(parsePosQtyKg("1.000"), null);

  const parsedPayload = createPosTransactionSchema.safeParse({
    items: [{ productId: "1", qtyKg: "0,25", unitPrice: "100", lineTotal: "25" }],
    paidAmount: "10000",
    total: "25",
  });
  assert.equal(parsedPayload.success, true);
  if (parsedPayload.success) {
    assert.deepEqual(parsedPayload.data, {
      items: [{ productId: "1", qtyKg: "0.25" }],
      paidAmount: "10000",
    });
  }

  assert.equal(canAccessRoute("cashier", "/kasir"), true);
  assert.equal(canAccessRoute("cashier", "/kasir/riwayat"), true);
  assert.equal(canAccessRoute("cashier", "/kasir/struk/TRX-20261204-0001"), true);
  assert.equal(canAccessRoute("admin", "/kasir/riwayat"), true);
  assert.equal(canAccessRoute("admin", "/kasir/struk/TRX-20261204-0001"), true);
  assert.equal(canAccessRoute("cashier", "/api/v1/pos/products"), true);
  assert.equal(canAccessRoute("cashier", "/api/v1/pos/transactions"), true);
  assert.equal(canAccessRoute("admin", "/api/v1/pos/transactions"), true);

  const anonRes = await proxy(new NextRequest("https://example.com/kasir"));
  assert.equal(anonRes.status, 307);
  assert.equal(new URL(anonRes.headers.get("location")!).pathname, "/login");

  const anonStrukRes = await proxy(
    new NextRequest("https://example.com/kasir/struk/TRX-20261204-0001"),
  );
  assert.equal(anonStrukRes.status, 307);
  assert.equal(new URL(anonStrukRes.headers.get("location")!).pathname, "/login");

  const anonRiwayatRes = await proxy(
    new NextRequest("https://example.com/kasir/riwayat"),
  );
  assert.equal(anonRiwayatRes.status, 307);
  assert.equal(new URL(anonRiwayatRes.headers.get("location")!).pathname, "/login");

  const { POST: posPost } = await import(
    "../src/app/api/v1/pos/transactions/route"
  );
  const evilRes = await posPost(
    new Request("http://localhost:3000/api/v1/pos/transactions", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "https://evil.example",
        "content-type": "application/json",
      },
      body: JSON.stringify({}),
    }),
  );
  assert.equal(evilRes.status, 403);
});

describe("integrasi DB Neon: transaksi POS, K16 eksak, atomisitas, konkurensi, dan pembersihan ZZ-TEST", () => {
  const TEST_COUNTER_SCOPE = "ZZ-TEST";
  const createdProductIds: bigint[] = [];
  const createdStockProductIds: bigint[] = [];
  const createdTransactionIds: bigint[] = [];
  const createdTransactionItemIds: bigint[] = [];
  const createdMovementIds: bigint[] = [];

  async function createTestPosProduct(params: {
    suffix: string;
    pricePerKg: string;
    costPerKg: string;
    qtyKg: string;
    isActive?: boolean;
  }) {
    const { prisma } = await import("../src/lib/db");
    const uniqueName = `ZZ-TEST-POS-${params.suffix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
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

  async function cleanupByRecordedIds() {
    const { prisma } = await import("../src/lib/db");
    if (createdMovementIds.length > 0) {
      await prisma.stock_movements.deleteMany({
        where: { id: { in: createdMovementIds } },
      });
      createdMovementIds.length = 0;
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
        where: { id: { in: createdProductIds } },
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

  test("transaksi K16 menyimpan line_total eksak 2 desimal, total Rp13.625, pos_sale reason null, dan canDelete=false", async () => {
    const { prisma } = await import("../src/lib/db");
    const { createPosTransaction, listPosActiveProducts } = await import(
      "../src/lib/pos"
    );
    const { deleteOrDeactivateProduct, listAdminProducts } = await import(
      "../src/lib/products"
    );

    const { product, name } = await createTestPosProduct({
      suffix: "K16",
      pricePerKg: "27250",
      costPerKg: "23000",
      qtyKg: "1.00",
    });

    const posList = await listPosActiveProducts({ q: name });
    assert.equal(posList.length, 1);
    assert.equal("costPerKg" in posList[0], false);
    assert.equal("cost_per_kg" in posList[0], false);

    const res = await createPosTransaction(
      {
        items: [
          { productId: product.id, qtyKg: "0.25" },
          { productId: product.id, qtyKg: "0.25" },
        ],
        paidAmount: "14000",
        cashierUserId: null,
      },
      { counterScope: TEST_COUNTER_SCOPE },
    );

    assert.equal(res.kind, "ok");
    if (res.kind !== "ok") return;

    const trxId = BigInt(res.summary.id);
    createdTransactionIds.push(trxId);

    assert.match(res.summary.trxNo, /^TRX-\d{8}-\d{4}$/);
    assert.doesNotMatch(res.summary.trxNo, /^TLR-/);
    assert.equal(res.summary.total, "13625");
    assert.equal(res.summary.subtotal, "13625");
    assert.equal(res.summary.paidAmount, "14000");
    assert.equal(res.summary.changeAmount, "375");

    const itemRows = await prisma.transaction_items.findMany({
      where: { transaction_id: trxId },
      orderBy: { id: "asc" },
    });
    for (const row of itemRows) {
      createdTransactionItemIds.push(row.id);
    }
    assert.equal(itemRows.length, 2);
    assert.equal(new Decimal(itemRows[0].line_total.toString()).toFixed(2), "6812.50");
    assert.equal(new Decimal(itemRows[1].line_total.toString()).toFixed(2), "6812.50");
    const lineSum = itemRows.reduce(
      (acc, r) => acc.plus(r.line_total.toString()),
      new Decimal("0"),
    );
    assert.equal(lineSum.toFixed(2), "13625.00");

    const movRows = await prisma.stock_movements.findMany({
      where: { ref_type: "pos_transaction", ref_id: trxId },
    });
    for (const mov of movRows) {
      createdMovementIds.push(mov.id);
    }
    assert.equal(movRows.length, 1);
    assert.equal(movRows[0].type, "pos_sale");
    assert.equal(movRows[0].reason, null);
    assert.equal(new Decimal(movRows[0].delta_kg.toString()).toFixed(2), "-0.50");
    assert.equal(new Decimal(movRows[0].qty_after_kg.toString()).toFixed(2), "0.50");

    const stockRow = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockRow.qty_kg.toString()).toFixed(2), "0.50");

    const adminList = await listAdminProducts({ q: name });
    assert.equal(adminList.length, 1);
    assert.equal(adminList[0].canDelete, false);
    assert.equal(adminList[0].hasTransactions, true);

    const delRes = await deleteOrDeactivateProduct(product.id);
    assert.equal(delRes.kind, "deactivated");
  });

  test("uang bayar kurang dan produk nonaktif ditolak tanpa mengubah stok", async () => {
    const { prisma } = await import("../src/lib/db");
    const { createPosTransaction } = await import("../src/lib/pos");

    const { product: activeProd } = await createTestPosProduct({
      suffix: "BayarKurang",
      pricePerKg: "28000",
      costPerKg: "24000",
      qtyKg: "5.00",
    });

    const underpaid = await createPosTransaction(
      {
        items: [{ productId: activeProd.id, qtyKg: "0.50" }],
        paidAmount: "10000",
        cashierUserId: null,
      },
      { counterScope: TEST_COUNTER_SCOPE },
    );
    assert.equal(underpaid.kind, "insufficient_payment");
    if (underpaid.kind === "insufficient_payment") {
      assert.match(underpaid.message, /Uang bayar kurang Rp4\.000/);
    }

    const stockAfterUnderpaid = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: activeProd.id },
    });
    assert.equal(new Decimal(stockAfterUnderpaid.qty_kg.toString()).toFixed(2), "5.00");

    const { product: inactiveProd } = await createTestPosProduct({
      suffix: "Nonaktif",
      pricePerKg: "30000",
      costPerKg: "26000",
      qtyKg: "10.00",
      isActive: false,
    });

    const inactiveRes = await createPosTransaction(
      {
        items: [{ productId: inactiveProd.id, qtyKg: "1.00" }],
        paidAmount: "30000",
        cashierUserId: null,
      },
      { counterScope: TEST_COUNTER_SCOPE },
    );
    assert.equal(inactiveRes.kind, "inactive_product");
  });

  test("jumlah melebihi stok ditolak dengan sisa stok dan kegagalan tengah transaksi membatalkan pengurangan stok", async () => {
    const { prisma } = await import("../src/lib/db");
    const { createPosTransaction } = await import("../src/lib/pos");

    const { product } = await createTestPosProduct({
      suffix: "LebihStok",
      pricePerKg: "38500",
      costPerKg: "33000",
      qtyKg: "3.50",
    });

    const overRes = await createPosTransaction(
      {
        items: [{ productId: product.id, qtyKg: "4.00" }],
        paidAmount: "200000",
        cashierUserId: null,
      },
      { counterScope: TEST_COUNTER_SCOPE },
    );
    assert.equal(overRes.kind, "insufficient_stock");
    if (overRes.kind === "insufficient_stock") {
      assert.match(overRes.message, /3,50 kg/);
    }

    const stockAfterOver = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockAfterOver.qty_kg.toString()).toFixed(2), "3.50");

    await assert.rejects(
      () =>
        createPosTransaction(
          {
            items: [{ productId: product.id, qtyKg: "1.00" }],
            paidAmount: "50000",
            cashierUserId: null,
          },
          {
            counterScope: TEST_COUNTER_SCOPE,
            afterStockUpdateHook: async () => {
              throw new Error("Simulasi gangguan di tengah transaksi");
            },
          },
        ),
      /Simulasi gangguan di tengah transaksi/,
    );

    const stockAfterFail = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockAfterFail.qty_kg.toString()).toFixed(2), "3.50");

    const movCount = await prisma.stock_movements.count({
      where: { product_id: product.id },
    });
    assert.equal(movCount, 0);
  });

  test("dua transaksi serentak pada stok 0,50 kg masing-masing 0,30 kg hanya satu yang berhasil", async () => {
    const { prisma } = await import("../src/lib/db");
    const { createPosTransaction } = await import("../src/lib/pos");

    const { product } = await createTestPosProduct({
      suffix: "Serentak",
      pricePerKg: "28000",
      costPerKg: "24000",
      qtyKg: "0.50",
    });

    const [first, second] = await Promise.all([
      createPosTransaction(
        {
          items: [{ productId: product.id, qtyKg: "0.30" }],
          paidAmount: "10000",
          cashierUserId: null,
        },
        { counterScope: TEST_COUNTER_SCOPE },
      ),
      createPosTransaction(
        {
          items: [{ productId: product.id, qtyKg: "0.30" }],
          paidAmount: "10000",
          cashierUserId: null,
        },
        { counterScope: TEST_COUNTER_SCOPE },
      ),
    ]);

    const results = [first, second];
    for (const r of results) {
      if (r.kind === "ok") {
        const trxId = BigInt(r.summary.id);
        createdTransactionIds.push(trxId);
        const itemRows = await prisma.transaction_items.findMany({
          where: { transaction_id: trxId },
          select: { id: true },
        });
        for (const row of itemRows) createdTransactionItemIds.push(row.id);
        const movRows = await prisma.stock_movements.findMany({
          where: { ref_type: "pos_transaction", ref_id: trxId },
          select: { id: true },
        });
        for (const m of movRows) createdMovementIds.push(m.id);
      }
    }

    assert.equal(results.filter((r) => r.kind === "ok").length, 1);
    assert.equal(results.filter((r) => r.kind === "insufficient_stock").length, 1);

    const stockRow = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockRow.qty_kg.toString()).toFixed(2), "0.20");
  });

  test("format struk, store_settings kosong/terisi, dan pembulatan hanya saat ada selisih", async () => {
    const {
      formatRupiahUpToTwoDecimals,
      formatSignedRupiahUpToTwoDecimals,
    } = await import("../src/lib/format");
    const { getJakartaDayRange, parseStoreReceiptProfile } = await import(
      "../src/lib/pos"
    );

    assert.equal(formatRupiahUpToTwoDecimals("28000.00"), "Rp28.000");
    assert.equal(formatRupiahUpToTwoDecimals("6812.50"), "Rp6.812,50");
    assert.equal(formatRupiahUpToTwoDecimals("-0.25"), "-Rp0,25");
    assert.equal(formatSignedRupiahUpToTwoDecimals("0.50"), "+Rp0,50");
    assert.equal(formatSignedRupiahUpToTwoDecimals("-0.25"), "-Rp0,25");

    assert.deepEqual(parseStoreReceiptProfile([]), {
      name: "",
      address: "",
      phone: "",
    });
    assert.deepEqual(
      parseStoreReceiptProfile([
        {
          key: "store_profile",
          value: {
            name: "Toko Telur Bu Cinta",
            address: "Jl. Pasar No. 1",
            phone: "08123456789",
          },
        },
      ]),
      {
        name: "Toko Telur Bu Cinta",
        address: "Jl. Pasar No. 1",
        phone: "08123456789",
      },
    );

    // 2026-12-03T17:30:00Z = 2026-12-04 00:30:00 Asia/Jakarta
    const earlyMorningJakarta = getJakartaDayRange(new Date("2026-12-03T17:30:00.000Z"));
    assert.equal(earlyMorningJakarta.ymd, "2026-12-04");
    assert.equal(earlyMorningJakarta.start.toISOString(), "2026-12-03T17:00:00.000Z");
    assert.equal(earlyMorningJakarta.end.toISOString(), "2026-12-04T17:00:00.000Z");
  });

  test("struk dibaca dari DB (bukan dihitung ulang), pembulatan muncul saat ada selisih, dan riwayat memfilter peran", async () => {
    const { prisma } = await import("../src/lib/db");
    const {
      createPosTransaction,
      getPosReceiptByTrxNo,
      listPosTransactionHistory,
    } = await import("../src/lib/pos");

    const { product } = await createTestPosProduct({
      suffix: "StrukRiwayat",
      pricePerKg: "27250",
      costPerKg: "23000",
      qtyKg: "5.00",
    });

    const kasirUser = await prisma.users.findFirst({
      where: { role: "cashier", is_active: true },
      select: { id: true, name: true },
    });

    // K09: 0.25 kg x Rp27.250 = Rp6.812,50 -> total Rp6.813 (selisih pembulatan +0.50)
    const resRound = await createPosTransaction(
      {
        items: [{ productId: product.id, qtyKg: "0.25" }],
        paidAmount: "10000",
        cashierUserId: kasirUser?.id ?? null,
      },
      { counterScope: TEST_COUNTER_SCOPE },
    );
    assert.equal(resRound.kind, "ok");
    if (resRound.kind !== "ok") return;
    const roundTrxId = BigInt(resRound.summary.id);
    createdTransactionIds.push(roundTrxId);

    // K16: 0.25 + 0.25 x Rp27.250 = Rp13.625,00 -> total Rp13.625 (tanpa selisih pembulatan)
    const resExact = await createPosTransaction(
      {
        items: [
          { productId: product.id, qtyKg: "0.25" },
          { productId: product.id, qtyKg: "0.25" },
        ],
        paidAmount: "14000",
        cashierUserId: kasirUser?.id ?? null,
      },
      { counterScope: TEST_COUNTER_SCOPE },
    );
    assert.equal(resExact.kind, "ok");
    if (resExact.kind !== "ok") return;
    const exactTrxId = BigInt(resExact.summary.id);
    createdTransactionIds.push(exactTrxId);

    for (const trxId of [roundTrxId, exactTrxId]) {
      const itemRows = await prisma.transaction_items.findMany({
        where: { transaction_id: trxId },
        select: { id: true },
      });
      for (const row of itemRows) createdTransactionItemIds.push(row.id);
      const movRows = await prisma.stock_movements.findMany({
        where: { ref_type: "pos_transaction", ref_id: trxId },
        select: { id: true },
      });
      for (const mov of movRows) createdMovementIds.push(mov.id);
    }

    // Ubah harga produk di master untuk memastikan struk tetap memakai snapshot DB
    await prisma.products.update({
      where: { id: product.id },
      data: { price_per_kg: new Prisma.Decimal("99000") },
    });

    const receiptRound = await getPosReceiptByTrxNo(resRound.summary.trxNo);
    assert.ok(receiptRound);
    assert.equal(receiptRound.trxNo, resRound.summary.trxNo);
    assert.equal(receiptRound.cashierName, kasirUser?.name ?? "");
    assert.equal(receiptRound.items.length, 1);
    assert.equal(receiptRound.items[0].unitPrice, "27250");
    assert.equal(receiptRound.items[0].lineTotal, "6812.50");
    assert.equal(receiptRound.hasRoundingDiff, true);
    assert.equal(receiptRound.roundingDiff, "0.50");
    assert.equal(receiptRound.total, "6813");
    assert.equal(receiptRound.paidAmount, "10000");
    assert.equal(receiptRound.changeAmount, "3187");

    const receiptExact = await getPosReceiptByTrxNo(resExact.summary.trxNo);
    assert.ok(receiptExact);
    assert.equal(receiptExact.hasRoundingDiff, false);
    assert.equal(receiptExact.roundingDiff, "0.00");
    assert.equal(receiptExact.total, "13625");

    const missingReceipt = await getPosReceiptByTrxNo("TRX-TIDAK-ADA-9999");
    assert.equal(missingReceipt, null);

    // Buat satu transaksi kemarin (Asia/Jakarta) untuk menguji filter riwayat cashier vs admin
    const yesterdaySoldAt = new Date(Date.now() - 36 * 60 * 60 * 1000);
    const yesterdayTrxNo = `ZZ-TEST-YEST-${Date.now()}`;
    const yesterdayTrx = await prisma.transactions.create({
      data: {
        trx_no: yesterdayTrxNo,
        source: "pos",
        status: "completed",
        sold_at: yesterdaySoldAt,
        subtotal: new Prisma.Decimal("20000"),
        shipping_fee: new Prisma.Decimal("0"),
        total: new Prisma.Decimal("20000"),
        paid_amount: new Prisma.Decimal("20000"),
        change_amount: new Prisma.Decimal("0"),
        cashier_id: kasirUser?.id ?? null,
      },
      select: { id: true },
    });
    createdTransactionIds.push(yesterdayTrx.id);

    const cashierHistory = await listPosTransactionHistory({ role: "cashier" });
    const exactIdx = cashierHistory.findIndex((t) => t.trxNo === resExact.summary.trxNo);
    const roundIdx = cashierHistory.findIndex((t) => t.trxNo === resRound.summary.trxNo);
    assert.ok(exactIdx !== -1 && roundIdx !== -1);
    assert.ok(exactIdx < roundIdx, "transaksi terbaru tampil lebih atas");
    assert.equal(
      cashierHistory.some((t) => t.trxNo === yesterdayTrxNo),
      false,
      "kasir hanya melihat transaksi hari ini",
    );

    const adminHistory = await listPosTransactionHistory({ role: "admin" });
    assert.equal(
      adminHistory.some((t) => t.trxNo === yesterdayTrxNo),
      true,
      "admin melihat transaksi lintas hari",
    );
  });
});
