import assert from "node:assert/strict";
import test, { after, afterEach, before, describe } from "node:test";
import Decimal from "decimal.js";
import dotenv from "dotenv";
import { NextRequest } from "next/server";
import { Prisma } from "../src/generated/prisma/client";
import { canAccessRoute } from "../src/lib/auth";
import { formatDateTimeJakarta, formatSignedKg } from "../src/lib/format";
import {
  adjustmentSchema,
  restockSchema,
  setStockSchema,
} from "../src/lib/validation/stock";
import { proxy } from "../src/proxy";

dotenv.config({ path: ".env.local" });
dotenv.config();

test("validasi Zod tambah stok dan koreksi stok menerima desimal koma dan menolak alasan kosong/angka tidak valid", () => {
  const okRestock = restockSchema.safeParse({
    amountKg: "10,00",
    reason: "  Pasokan pagi  ",
  });
  assert.equal(okRestock.success, true);
  if (okRestock.success) {
    assert.equal(okRestock.data.amountKg, "10.00");
    assert.equal(okRestock.data.reason, "Pasokan pagi");
  }

  const okAdjust = adjustmentSchema.safeParse({
    deltaKg: "-1,50",
    reason: "Telur pecah",
  });
  assert.equal(okAdjust.success, true);
  if (okAdjust.success) {
    assert.equal(okAdjust.data.deltaKg, "-1.50");
  }

  for (const emptyReason of ["", "   ", "\t\n"]) {
    const r = restockSchema.safeParse({ amountKg: "5,00", reason: emptyReason });
    assert.equal(r.success, false, "restok alasan kosong harus ditolak");
    const a = adjustmentSchema.safeParse({ deltaKg: "-1,00", reason: emptyReason });
    assert.equal(a.success, false, "koreksi alasan kosong harus ditolak");
    const s = setStockSchema.safeParse({ targetQtyKg: "5,00", reason: emptyReason });
    assert.equal(s.success, false, "atur stok alasan kosong harus ditolak");
  }

  for (const badRestock of ["", "0", "0,00", "-2,00", "abc", "1.000", "1,234"]) {
    const r = restockSchema.safeParse({ amountKg: badRestock, reason: "Uji" });
    assert.equal(r.success, false, `restok "${badRestock}" harus ditolak`);
  }

  for (const badAdjust of ["", "0", "0,00", "-0", "abc", "1.000", "-1,234"]) {
    const a = adjustmentSchema.safeParse({ deltaKg: badAdjust, reason: "Uji" });
    assert.equal(a.success, false, `koreksi "${badAdjust}" harus ditolak`);
  }

  for (const missingReason of [{}, { reason: null }]) {
    const s = setStockSchema.safeParse({ targetQtyKg: "5,00", ...missingReason });
    assert.equal(s.success, false, "atur stok tanpa alasan harus ditolak");
    if (!s.success) {
      assert.equal(s.error.issues[0]?.message, "Alasan wajib diisi.");
    }
  }

  const okSetZero = setStockSchema.safeParse({
    targetQtyKg: "0",
    reason: "Stok habis",
  });
  assert.equal(okSetZero.success, true);
  if (okSetZero.success) {
    assert.equal(okSetZero.data.targetQtyKg, "0.00");
    assert.equal(okSetZero.data.reason, "Stok habis");
  }

  const okSetDecimal = setStockSchema.safeParse({
    targetQtyKg: "12,5",
    reason: "  Opname pagi  ",
  });
  assert.equal(okSetDecimal.success, true);
  if (okSetDecimal.success) {
    assert.equal(okSetDecimal.data.targetQtyKg, "12.50");
    assert.equal(okSetDecimal.data.reason, "Opname pagi");
  }

  for (const badTarget of ["", "-1,00", "abc", "1.000", "1,234"]) {
    const s = setStockSchema.safeParse({ targetQtyKg: badTarget, reason: "Uji" });
    assert.equal(s.success, false, `atur stok "${badTarget}" harus ditolak`);
  }
});

test("toAdminStockDto memakai COALESCE(stocks.threshold_kg, global) dan kondisi is_active && qty_kg <= ambang", async () => {
  const { toAdminStockDto } = await import("../src/lib/stocks");
  const now = new Date("2026-12-01T10:00:00.000Z");
  const globalThreshold = new Decimal("5.00");

  const lowGlobal = toAdminStockDto(
    {
      id: BigInt(1),
      name: "Telur A",
      category: null,
      is_active: true,
      updated_at: now,
      stocks: {
        qty_kg: new Prisma.Decimal("5.00"),
        threshold_kg: null,
        updated_at: now,
      },
    },
    globalThreshold,
  );
  assert.equal(lowGlobal.thresholdKg, "5.00");
  assert.equal(lowGlobal.isLowStock, true);

  const customThreshold = toAdminStockDto(
    {
      id: BigInt(2),
      name: "Telur B",
      category: null,
      is_active: true,
      updated_at: now,
      stocks: {
        qty_kg: new Prisma.Decimal("7.50"),
        threshold_kg: new Prisma.Decimal("8.00"),
        updated_at: now,
      },
    },
    globalThreshold,
  );
  assert.equal(customThreshold.thresholdKg, "8.00");
  assert.equal(customThreshold.isLowStock, true);

  const inactiveLow = toAdminStockDto(
    {
      id: BigInt(3),
      name: "Telur Nonaktif",
      category: null,
      is_active: false,
      updated_at: now,
      stocks: {
        qty_kg: new Prisma.Decimal("1.00"),
        threshold_kg: null,
        updated_at: now,
      },
    },
    globalThreshold,
  );
  assert.equal(inactiveLow.isLowStock, false);

  assert.equal(formatSignedKg("10.00"), "+10,00 kg");
  assert.equal(formatSignedKg("-1.50"), "-1,50 kg");
  assert.match(formatDateTimeJakarta("2026-12-01T12:00:00.000Z"), /WIB$/);

  const midnightJakarta = formatDateTimeJakarta("2026-12-01T17:05:00Z");
  assert.match(midnightJakarta, /02 Des 2026/);
  assert.match(midnightJakarta, /00\.05\.00 WIB$/);
  assert.doesNotMatch(midnightJakarta, /24\.05/);
});

test("rute /admin/stok dan /api/v1/stocks hanya untuk admin serta menolak Origin lintas domain (403)", async () => {
  process.env.DATABASE_URL ??= "postgresql://user:pass@localhost:5432/db";
  process.env.SESSION_SECRET ??= "test-session-secret-at-least-32-chars-long";

  assert.equal(canAccessRoute("cashier", "/admin/stok"), false);
  assert.equal(canAccessRoute("cashier", "/api/v1/stocks"), false);
  assert.equal(canAccessRoute("cashier", "/api/v1/stocks/1/restock"), false);
  assert.equal(canAccessRoute("cashier", "/api/v1/stocks/1/adjust"), false);
  assert.equal(canAccessRoute("admin", "/admin/stok"), true);
  assert.equal(canAccessRoute("admin", "/api/v1/stocks"), true);

  const anonRes = await proxy(new NextRequest("https://example.com/admin/stok"));
  assert.equal(anonRes.status, 307);
  assert.equal(new URL(anonRes.headers.get("location")!).pathname, "/login");

  const { POST: restockPost } = await import(
    "../src/app/api/v1/stocks/[productId]/restock/route"
  );
  const { POST: adjustPost } = await import(
    "../src/app/api/v1/stocks/[productId]/adjust/route"
  );
  const { POST: setPost } = await import(
    "../src/app/api/v1/stocks/[productId]/set/route"
  );

  assert.equal(canAccessRoute("cashier", "/api/v1/stocks/1/set"), false);

  const evilHeaders = {
    host: "localhost:3000",
    origin: "https://evil.example",
    "content-type": "application/json",
  };
  const ctx = { params: Promise.resolve({ productId: "1" }) };

  const restockRes = await restockPost(
    new Request("http://localhost:3000/api/v1/stocks/1/restock", {
      method: "POST",
      headers: evilHeaders,
      body: JSON.stringify({ amountKg: "10,00", reason: "Uji" }),
    }),
    ctx,
  );
  assert.equal(restockRes.status, 403);

  const adjustRes = await adjustPost(
    new Request("http://localhost:3000/api/v1/stocks/1/adjust", {
      method: "POST",
      headers: evilHeaders,
      body: JSON.stringify({ deltaKg: "-1,50", reason: "Uji" }),
    }),
    ctx,
  );
  assert.equal(adjustRes.status, 403);

  const setCrossOriginRes = await setPost(
    new Request("http://localhost:3000/api/v1/stocks/1/set", {
      method: "POST",
      headers: evilHeaders,
      body: JSON.stringify({ targetQtyKg: "5,00" }),
    }),
    ctx,
  );
  assert.equal(setCrossOriginRes.status, 403);

  const setAnonRes = await setPost(
    new Request("http://localhost:3000/api/v1/stocks/1/set", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ targetQtyKg: "5,00" }),
    }),
    ctx,
  );
  assert.equal(setAnonRes.status, 401);
});

describe("integrasi DB Neon: restok, koreksi, konkurensi, dan canDelete (data ZZ-TEST-*)", () => {
  const createdProductIds: bigint[] = [];
  const createdStockProductIds: bigint[] = [];
  const createdMovementIds: bigint[] = [];

  async function createTestProductWithStock(params: {
    suffix: string;
    qtyKg: string;
    thresholdKg?: string | null;
    withInitialMovement?: boolean;
  }) {
    const { prisma } = await import("../src/lib/db");
    const uniqueName = `ZZ-TEST-Stok-${params.suffix}-${Date.now()}`;
    const created = await prisma.$transaction(
      async (tx) => {
        const product = await tx.products.create({
          data: {
            name: uniqueName,
            price_per_kg: new Prisma.Decimal("30000"),
            cost_per_kg: new Prisma.Decimal("24000"),
            is_active: true,
          },
        });
        await tx.stocks.create({
          data: {
            product_id: product.id,
            qty_kg: new Prisma.Decimal(params.qtyKg),
            threshold_kg:
              params.thresholdKg !== undefined && params.thresholdKg !== null
                ? new Prisma.Decimal(params.thresholdKg)
                : null,
          },
        });
        let initialMovementId: bigint | null = null;
        if (params.withInitialMovement) {
          const mov = await tx.stock_movements.create({
            data: {
              product_id: product.id,
              type: "restock",
              delta_kg: new Prisma.Decimal(params.qtyKg),
              qty_after_kg: new Prisma.Decimal(params.qtyKg),
              ref_type: "initial_stock",
              reason: "Stok awal produk",
              actor_id: null,
            },
          });
          initialMovementId = mov.id;
        }
        return { product, initialMovementId };
      },
      { maxWait: 10000, timeout: 15000 },
    );

    createdProductIds.push(created.product.id);
    createdStockProductIds.push(created.product.id);
    if (created.initialMovementId !== null) {
      createdMovementIds.push(created.initialMovementId);
    }
    return { product: created.product, name: uniqueName };
  }

  async function cleanupByRecordedIds() {
    const { prisma } = await import("../src/lib/db");
    if (createdMovementIds.length > 0) {
      await prisma.stock_movements.deleteMany({
        where: { id: { in: createdMovementIds } },
      });
      createdMovementIds.length = 0;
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
    await prisma.$disconnect();
  });

  test("restok +10,00 jadi tepat +10,00 dan koreksi -1,50 jadi tepat -1,50 dengan ref_type wajib", async () => {
    const { applyStockMutation, listProductStockMovements } = await import(
      "../src/lib/stocks"
    );
    const { product } = await createTestProductWithStock({
      suffix: "RestokKoreksi",
      qtyKg: "5.00",
    });

    const restockRes = await applyStockMutation({
      productId: product.id,
      type: "restock",
      deltaKg: "10.00",
      reason: "ZZ-TEST-Pasokan pagi",
      actorUserId: null,
    });
    assert.equal(restockRes.kind, "ok");
    if (restockRes.kind === "ok") {
      createdMovementIds.push(BigInt(restockRes.movement.id));
      assert.equal(restockRes.item.qtyKg, "15.00");
      assert.equal(restockRes.item.isLowStock, false);
      assert.equal(restockRes.movement.deltaKg, "10.00");
      assert.equal(restockRes.movement.qtyAfterKg, "15.00");
      assert.equal(restockRes.movement.refType, "manual_restock");
      assert.equal(restockRes.movement.reason, "ZZ-TEST-Pasokan pagi");
    }

    const adjustRes = await applyStockMutation({
      productId: product.id,
      type: "adjustment",
      deltaKg: "-1.50",
      reason: "ZZ-TEST-Telur pecah",
      actorUserId: null,
    });
    assert.equal(adjustRes.kind, "ok");
    if (adjustRes.kind === "ok") {
      createdMovementIds.push(BigInt(adjustRes.movement.id));
      assert.equal(adjustRes.item.qtyKg, "13.50");
      assert.equal(adjustRes.movement.deltaKg, "-1.50");
      assert.equal(adjustRes.movement.qtyAfterKg, "13.50");
      assert.equal(adjustRes.movement.refType, "manual_adjustment");
      assert.equal(adjustRes.movement.reason, "ZZ-TEST-Telur pecah");
    }

    const history = await listProductStockMovements(product.id);
    assert.equal(history.kind, "ok");
    if (history.kind === "ok") {
      assert.equal(history.items.length, 2);
      assert.equal(history.items[0].deltaKg, "-1.50");
      assert.equal(history.items[1].deltaKg, "10.00");
    }
  });

  test("koreksi yang membuat stok negatif ditolak dan tidak mengubah stok maupun riwayat", async () => {
    const { prisma } = await import("../src/lib/db");
    const { applyStockMutation } = await import("../src/lib/stocks");
    const { product } = await createTestProductWithStock({
      suffix: "TolakNegatif",
      qtyKg: "5.00",
    });

    const adjustRes = await applyStockMutation({
      productId: product.id,
      type: "adjustment",
      deltaKg: "-6.00",
      reason: "ZZ-TEST-Koreksi berlebih",
      actorUserId: null,
    });
    assert.equal(adjustRes.kind, "insufficient_stock");

    const stockRow = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockRow.qty_kg.toString()).toFixed(2), "5.00");

    const movCount = await prisma.stock_movements.count({
      where: { product_id: product.id },
    });
    assert.equal(movCount, 0);
  });

  test("dua permintaan koreksi serentak tidak membuat stok negatif", async () => {
    const { prisma } = await import("../src/lib/db");
    const { applyStockMutation } = await import("../src/lib/stocks");
    const { product } = await createTestProductWithStock({
      suffix: "Serentak",
      qtyKg: "5.00",
    });

    const [first, second] = await Promise.all([
      applyStockMutation({
        productId: product.id,
        type: "adjustment",
        deltaKg: "-4.00",
        reason: "ZZ-TEST-Koreksi-1",
        actorUserId: null,
      }),
      applyStockMutation({
        productId: product.id,
        type: "adjustment",
        deltaKg: "-4.00",
        reason: "ZZ-TEST-Koreksi-2",
        actorUserId: null,
      }),
    ]);

    const results = [first, second];
    for (const res of results) {
      if (res.kind === "ok") {
        createdMovementIds.push(BigInt(res.movement.id));
      }
    }

    const okCount = results.filter((r) => r.kind === "ok").length;
    const rejectedCount = results.filter((r) => r.kind === "insufficient_stock").length;
    assert.equal(okCount, 1);
    assert.equal(rejectedCount, 1);

    const stockRow = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockRow.qty_kg.toString()).toFixed(2), "1.00");

    const movCount = await prisma.stock_movements.count({
      where: { product_id: product.id },
    });
    assert.equal(movCount, 1);
  });

  test("produk yang pernah direstok memiliki canDelete=false dan tidak bisa dihapus permanen", async () => {
    const { prisma } = await import("../src/lib/db");
    const { applyStockMutation } = await import("../src/lib/stocks");
    const { deleteOrDeactivateProduct, listAdminProducts } = await import(
      "../src/lib/products"
    );

    const { product, name } = await createTestProductWithStock({
      suffix: "RestokNoDelete",
      qtyKg: "3.00",
      withInitialMovement: true,
    });

    const restockRes = await applyStockMutation({
      productId: product.id,
      type: "restock",
      deltaKg: "2.00",
      reason: "ZZ-TEST-Restok kedua",
      actorUserId: null,
    });
    assert.equal(restockRes.kind, "ok");
    if (restockRes.kind === "ok") {
      createdMovementIds.push(BigInt(restockRes.movement.id));
    }

    const listed = await listAdminProducts({ q: name });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].canDelete, false);
    assert.equal(listed[0].qtyKg, "5.00");

    const delRes = await deleteOrDeactivateProduct(product.id);
    assert.equal(delRes.kind, "deactivated");
    if (delRes.kind === "deactivated") {
      assert.equal(delRes.item.isActive, false);
      assert.equal(delRes.item.canDelete, false);
    }

    const dbProduct = await prisma.products.findUnique({ where: { id: product.id } });
    assert.ok(dbProduct);
    assert.equal(dbProduct.is_active, false);
  });

  test("Atur stok menjadi menghasilkan stok eksak, mencatat alasan, dan menolak selisih nol", async () => {
    const { prisma } = await import("../src/lib/db");
    const { setStockToTarget } = await import("../src/lib/stocks");

    const { product } = await createTestProductWithStock({
      suffix: "AturEksak",
      qtyKg: "10.00",
    });

    // Turunkan ke 6,75 kg
    const downRes = await setStockToTarget({
      productId: product.id,
      targetQtyKg: "6.75",
      reason: "ZZ-TEST Telur pecah",
      actorUserId: null,
    });
    assert.equal(downRes.kind, "ok");
    if (downRes.kind === "ok") {
      createdMovementIds.push(BigInt(downRes.movement.id));
      assert.equal(downRes.item.qtyKg, "6.75");
      assert.equal(downRes.movement.type, "adjustment");
      assert.equal(downRes.movement.refType, "manual_adjustment");
      assert.equal(downRes.movement.deltaKg, "-3.25");
      assert.equal(downRes.movement.qtyAfterKg, "6.75");
      assert.equal(downRes.movement.reason, "ZZ-TEST Telur pecah");
    }

    // Naikkan ke 12,25 kg dengan alasan khusus
    const upRes = await setStockToTarget({
      productId: product.id,
      targetQtyKg: "12.25",
      reason: "ZZ-TEST Hitung ulang rak",
      actorUserId: null,
    });
    assert.equal(upRes.kind, "ok");
    if (upRes.kind === "ok") {
      createdMovementIds.push(BigInt(upRes.movement.id));
      assert.equal(upRes.item.qtyKg, "12.25");
      assert.equal(upRes.movement.deltaKg, "5.50");
      assert.equal(upRes.movement.reason, "ZZ-TEST Hitung ulang rak");
    }

    // Selisih nol (tetap 12,25 kg) harus ditolak tanpa membuat stock_movements baru
    const zeroDiffRes = await setStockToTarget({
      productId: product.id,
      targetQtyKg: "12.25",
      reason: "Tidak berubah",
      actorUserId: null,
    });
    assert.equal(zeroDiffRes.kind, "no_change");

    // Atur menjadi 0,00 kg -> eksak 0,00
    const zeroStockRes = await setStockToTarget({
      productId: product.id,
      targetQtyKg: "0.00",
      reason: "ZZ-TEST Stok habis",
      actorUserId: null,
    });
    assert.equal(zeroStockRes.kind, "ok");
    if (zeroStockRes.kind === "ok") {
      createdMovementIds.push(BigInt(zeroStockRes.movement.id));
      assert.equal(zeroStockRes.item.qtyKg, "0.00");
      assert.equal(zeroStockRes.movement.deltaKg, "-12.25");
      assert.equal(zeroStockRes.movement.reason, "ZZ-TEST Stok habis");
    }

    const stockRow = await prisma.stocks.findUniqueOrThrow({
      where: { product_id: product.id },
    });
    assert.equal(new Decimal(stockRow.qty_kg.toString()).toFixed(2), "0.00");

    const movCount = await prisma.stock_movements.count({
      where: { product_id: product.id },
    });
    assert.equal(movCount, 3);
  });
});
