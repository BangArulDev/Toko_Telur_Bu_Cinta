import assert from "node:assert/strict";
import test, { after, afterEach, before, describe } from "node:test";
import dotenv from "dotenv";
import { NextRequest } from "next/server";
import { Prisma } from "../src/generated/prisma/client";
import { canAccessRoute } from "../src/lib/auth";
import { formatKg, formatRupiah } from "../src/lib/format";
import {
  createProductSchema,
  updateProductSchema,
} from "../src/lib/validation/product";
import { proxy } from "../src/proxy";

dotenv.config({ path: ".env.local" });
dotenv.config();

test("validasi tambah produk menerima input lengkap dan menolak kolom wajib kosong, huruf, atau negatif", () => {
  const valid = createProductSchema.safeParse({
    name: "Telur Ayam Kampung",
    pricePerKg: "55000",
    costPerKg: "48000",
    initialStockKg: "10,5",
    category: "",
    description: "",
    photoUrl: "/products/telur-1kg.jpg",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.name, "Telur Ayam Kampung");
    assert.equal(valid.data.pricePerKg, "55000");
    assert.equal(valid.data.costPerKg, "48000");
    assert.equal(valid.data.initialStockKg, "10.50");
    assert.equal(valid.data.category, null);
    assert.equal(valid.data.description, null);
    assert.equal(valid.data.photoUrl, "/products/telur-1kg.jpg");
  }

  const emptyName = createProductSchema.safeParse({
    name: "   ",
    pricePerKg: "30000",
    costPerKg: "24000",
    initialStockKg: "10",
  });
  assert.equal(emptyName.success, false);

  const emptyPrice = createProductSchema.safeParse({
    name: "Telur Uji",
    pricePerKg: "",
    costPerKg: "24000",
    initialStockKg: "10",
  });
  assert.equal(emptyPrice.success, false);
  if (!emptyPrice.success) {
    assert.match(emptyPrice.error.issues[0].message, /tanpa titik atau koma, contoh 30000/);
  }

  for (const badCost of ["", "abc", "-1000", "24000.5"]) {
    const res = createProductSchema.safeParse({
      name: "Telur Uji",
      pricePerKg: "30000",
      costPerKg: badCost,
      initialStockKg: "10",
    });
    assert.equal(res.success, false, `costPerKg "${badCost}" harus ditolak`);
  }

  for (const badStock of ["", "abc", "-1", "10.123", "1.000"]) {
    const res = createProductSchema.safeParse({
      name: "Telur Uji",
      pricePerKg: "30000",
      costPerKg: "24000",
      initialStockKg: badStock,
    });
    assert.equal(res.success, false, `initialStockKg "${badStock}" harus ditolak`);
    if (!res.success) {
      assert.match(
        res.error.issues[0].message,
        /gunakan koma untuk desimal, tanpa titik ribuan, contoh 1,5/,
      );
    }
  }
});

test("validasi photoUrl hanya menerima kosong atau jalur lokal public dengan ekstensi gambar", () => {
  for (const goodPhoto of [
    "",
    "   ",
    "/products/telur.jpg",
    "/products/telur-1kg.jpeg",
    "/icons/icon-192.png",
    "/products/telur.webp",
    "/products/telur-placeholder.svg",
  ]) {
    const okRes = updateProductSchema.safeParse({
      name: "Telur Ayam Ras",
      pricePerKg: "28000",
      costPerKg: "24000",
      photoUrl: goodPhoto,
    });
    assert.equal(okRes.success, true, `photoUrl "${goodPhoto}" harus diterima`);
  }

  for (const badPhoto of [
    "http://example.com/telur.jpg",
    "https://example.com/telur.png",
    "//cdn.example.com/telur.jpg",
    "/products//telur.jpg",
    "/products/../secret.png",
    "/products\\telur.png",
    "products/telur.jpg",
    "/products/telur.gif",
    "/products/tanpa-ekstensi",
    "javascript:alert(1)",
  ]) {
    const badRes = updateProductSchema.safeParse({
      name: "Telur Ayam Ras",
      pricePerKg: "28000",
      costPerKg: "24000",
      photoUrl: badPhoto,
    });
    assert.equal(badRes.success, false, `photoUrl "${badPhoto}" harus ditolak`);
  }
});

test("format Rupiah, kg, dan toAdminProductDto memakai Decimal dua desimal tanpa fallback angka JS", async () => {
  assert.equal(formatRupiah("28000"), "Rp28.000");
  assert.equal(formatRupiah("0"), "Rp0");
  assert.equal(formatKg("10"), "10,00 kg");
  assert.equal(formatKg("1.5"), "1,50 kg");
  assert.equal(formatKg("0.25"), "0,25 kg");

  const { canHardDeleteProduct, toAdminProductDto } = await import(
    "../src/lib/products"
  );
  const now = new Date("2026-12-01T10:00:00.000Z");

  const dtoNoStock = toAdminProductDto({
    id: BigInt(10),
    name: "Telur Uji",
    category: null,
    description: null,
    price_per_kg: new Prisma.Decimal("28000"),
    cost_per_kg: new Prisma.Decimal("24000"),
    photo_url: null,
    is_active: true,
    created_at: now,
    updated_at: now,
    stocks: null,
    _count: { transaction_items: 0 },
    stock_movements: [],
  });
  assert.equal(dtoNoStock.qtyKg, "0.00");
  assert.equal(dtoNoStock.canDelete, true);

  const dtoWithStock = toAdminProductDto({
    id: BigInt(11),
    name: "Telur Uji 2",
    category: null,
    description: null,
    price_per_kg: new Prisma.Decimal("30000"),
    cost_per_kg: new Prisma.Decimal("24000"),
    photo_url: "/products/telur-placeholder.svg",
    is_active: true,
    created_at: now,
    updated_at: now,
    stocks: {
      qty_kg: new Prisma.Decimal("12.5"),
      threshold_kg: new Prisma.Decimal("15"),
    },
    _count: { transaction_items: 2 },
    stock_movements: [],
  });
  assert.equal(dtoWithStock.qtyKg, "12.50");
  assert.equal(dtoWithStock.thresholdKg, "15.00");
  assert.equal(dtoWithStock.hasTransactions, true);
  assert.equal(dtoWithStock.canDelete, false);

  const dtoInitialOnly = toAdminProductDto({
    id: BigInt(12),
    name: "Telur Uji 3",
    category: null,
    description: null,
    price_per_kg: new Prisma.Decimal("30000"),
    cost_per_kg: new Prisma.Decimal("24000"),
    photo_url: null,
    is_active: true,
    created_at: now,
    updated_at: now,
    stocks: { qty_kg: new Prisma.Decimal("10.00"), threshold_kg: null },
    _count: { transaction_items: 0 },
    stock_movements: [
      { id: BigInt(1), type: "restock", ref_type: "initial_stock", reason: "Stok awal produk" },
    ],
  });
  assert.equal(dtoInitialOnly.canDelete, true);
  assert.equal(dtoInitialOnly.thresholdKg, null);

  assert.equal(
    canHardDeleteProduct({
      txCount: 0,
      movements: [{ type: "restock", ref_type: "", reason: "Pasokan pagi" }],
    }),
    false,
  );
  assert.equal(
    canHardDeleteProduct({
      txCount: 0,
      movements: [{ type: "restock", ref_type: null, reason: "Pasokan pagi" }],
    }),
    false,
  );
  assert.equal(
    canHardDeleteProduct({
      txCount: 0,
      movements: [{ type: "restock", ref_type: null, reason: "Stok awal produk" }],
    }),
    true,
  );
});

test("halaman /admin/produk, API produk, dan mutasi produk menolak Origin lintas domain (403)", async () => {
  process.env.DATABASE_URL ??= "postgresql://user:pass@localhost:5432/db";
  process.env.SESSION_SECRET ??= "test-session-secret-at-least-32-chars-long";

  assert.equal(canAccessRoute("cashier", "/admin/produk"), false);
  assert.equal(canAccessRoute("cashier", "/api/v1/products"), false);
  assert.equal(canAccessRoute("cashier", "/api/v1/products/1"), false);
  assert.equal(canAccessRoute("admin", "/admin/produk"), true);
  assert.equal(canAccessRoute("admin", "/api/v1/products"), true);

  const anonRes = await proxy(new NextRequest("https://example.com/admin/produk"));
  assert.equal(anonRes.status, 307);
  assert.equal(new URL(anonRes.headers.get("location")!).pathname, "/login");

  const { POST: createProductPost } = await import("../src/app/api/v1/products/route");
  const {
    PUT: updateProductPut,
    PATCH: patchProductStatus,
    DELETE: deleteProductDelete,
  } = await import("../src/app/api/v1/products/[id]/route");

  const evilHeaders = {
    host: "localhost:3000",
    origin: "https://evil.example",
    "content-type": "application/json",
  };

  const postRes = await createProductPost(
    new Request("http://localhost:3000/api/v1/products", {
      method: "POST",
      headers: evilHeaders,
      body: JSON.stringify({}),
    }),
  );
  assert.equal(postRes.status, 403);

  const ctx = { params: Promise.resolve({ id: "1" }) };
  const putRes = await updateProductPut(
    new Request("http://localhost:3000/api/v1/products/1", {
      method: "PUT",
      headers: evilHeaders,
      body: JSON.stringify({}),
    }),
    ctx,
  );
  assert.equal(putRes.status, 403);

  const patchRes = await patchProductStatus(
    new Request("http://localhost:3000/api/v1/products/1", {
      method: "PATCH",
      headers: evilHeaders,
      body: JSON.stringify({ isActive: false }),
    }),
    ctx,
  );
  assert.equal(patchRes.status, 403);

  const deleteRes = await deleteProductDelete(
    new Request("http://localhost:3000/api/v1/products/1", {
      method: "DELETE",
      headers: evilHeaders,
    }),
    ctx,
  );
  assert.equal(deleteRes.status, 403);
});

test("deleteOrDeactivateProduct menangkap galat foreign key (P2003) lalu menonaktifkan produk", async () => {
  const { deleteOrDeactivateProduct } = await import("../src/lib/products");
  const now = new Date();
  let deactivated = false;

  const mockDb = {
    $transaction: async () => {
      throw new Prisma.PrismaClientKnownRequestError("FK constraint", {
        code: "P2003",
        clientVersion: "7.10.1",
      });
    },
    products: {
      update: async () => {
        deactivated = true;
        return {
          id: BigInt(999),
          name: "ZZ-TEST-FK-Fallback",
          category: null,
          description: null,
          price_per_kg: new Prisma.Decimal("30000"),
          cost_per_kg: new Prisma.Decimal("24000"),
          photo_url: null,
          is_active: false,
          created_at: now,
          updated_at: now,
          stocks: { qty_kg: new Prisma.Decimal("5.00"), threshold_kg: null },
          _count: { transaction_items: 0 },
          stock_movements: [],
        };
      },
    },
  };

  const result = await deleteOrDeactivateProduct(BigInt(999), {
    db: mockDb as unknown as Parameters<typeof deleteOrDeactivateProduct>[1] extends infer O
      ? O extends { db?: infer D }
        ? D
        : never
      : never,
  });

  assert.equal(deactivated, true);
  assert.equal(result.kind, "deactivated");
  if (result.kind === "deactivated") {
    assert.equal(result.item.isActive, false);
  }
});

describe("integrasi DB Neon: hapus vs nonaktifkan produk (data ZZ-TEST-*)", () => {
  const createdProductIds: bigint[] = [];
  const createdTransactionIds: bigint[] = [];

  async function cleanupCreatedRecords() {
    const { prisma } = await import("../src/lib/db");
    if (createdTransactionIds.length > 0) {
      await prisma.transaction_items.deleteMany({
        where: { transaction_id: { in: createdTransactionIds } },
      });
      await prisma.transactions.deleteMany({
        where: { id: { in: createdTransactionIds } },
      });
      createdTransactionIds.length = 0;
    }
    if (createdProductIds.length > 0) {
      await prisma.transaction_items.deleteMany({
        where: { product_id: { in: createdProductIds } },
      });
      await prisma.stock_movements.deleteMany({
        where: { product_id: { in: createdProductIds } },
      });
      await prisma.stocks.deleteMany({
        where: { product_id: { in: createdProductIds } },
      });
      await prisma.products.deleteMany({
        where: { id: { in: createdProductIds } },
      });
      createdProductIds.length = 0;
    }
  }

  afterEach(async () => {
    await cleanupCreatedRecords();
  });

  before(async () => {
    const { prisma } = await import("../src/lib/db");
    await prisma.$queryRawUnsafe("SELECT 1");
  });

  after(async () => {
    await cleanupCreatedRecords();
    const { prisma } = await import("../src/lib/db");
    await prisma.$disconnect();
  });

  test("produk hanya dengan satu catatan stok awal (ref_type=initial_stock) dihapus permanen bersama stocks", async () => {
    const { prisma } = await import("../src/lib/db");
    const { deleteOrDeactivateProduct } = await import("../src/lib/products");

    const uniqueName = `ZZ-TEST-Hapus-${Date.now()}`;
    const product = await prisma.$transaction(async (tx) => {
      const p = await tx.products.create({
        data: {
          name: uniqueName,
          price_per_kg: new Prisma.Decimal("30000"),
          cost_per_kg: new Prisma.Decimal("24000"),
          is_active: true,
        },
      });
      await tx.stocks.create({
        data: {
          product_id: p.id,
          qty_kg: new Prisma.Decimal("10.00"),
        },
      });
      await tx.stock_movements.create({
        data: {
          product_id: p.id,
          type: "restock",
          delta_kg: new Prisma.Decimal("10.00"),
          qty_after_kg: new Prisma.Decimal("10.00"),
          ref_type: "initial_stock",
          reason: "Stok awal produk",
          actor_id: null,
        },
      });
      return p;
    }, { maxWait: 10000, timeout: 15000 });
    createdProductIds.push(product.id);

    const res = await deleteOrDeactivateProduct(product.id);
    assert.equal(res.kind, "deleted");

    const remainingProduct = await prisma.products.findUnique({ where: { id: product.id } });
    const remainingStock = await prisma.stocks.findUnique({ where: { product_id: product.id } });
    const remainingMov = await prisma.stock_movements.count({ where: { product_id: product.id } });
    assert.equal(remainingProduct, null);
    assert.equal(remainingStock, null);
    assert.equal(remainingMov, 0);
  });

  test("produk yang punya riwayat stock_movements selain stok awal hanya dinonaktifkan dan stok tambahan tidak ikut terhapus", async () => {
    const { prisma } = await import("../src/lib/db");
    const { deleteOrDeactivateProduct, listAdminProducts } = await import(
      "../src/lib/products"
    );

    const uniqueName = `ZZ-TEST-Nonaktif-Mov-${Date.now()}`;
    const product = await prisma.$transaction(async (tx) => {
      const p = await tx.products.create({
        data: {
          name: uniqueName,
          price_per_kg: new Prisma.Decimal("30000"),
          cost_per_kg: new Prisma.Decimal("24000"),
          is_active: true,
        },
      });
      await tx.stocks.create({
        data: {
          product_id: p.id,
          qty_kg: new Prisma.Decimal("8.50"),
        },
      });
      await tx.stock_movements.create({
        data: {
          product_id: p.id,
          type: "restock",
          delta_kg: new Prisma.Decimal("10.00"),
          qty_after_kg: new Prisma.Decimal("10.00"),
          ref_type: "initial_stock",
          reason: "Stok awal produk",
          actor_id: null,
        },
      });
      await tx.stock_movements.create({
        data: {
          product_id: p.id,
          type: "adjustment",
          delta_kg: new Prisma.Decimal("-1.50"),
          qty_after_kg: new Prisma.Decimal("8.50"),
          ref_type: "manual_adjustment",
          reason: "ZZ-TEST-Koreksi-Pecah",
          actor_id: null,
        },
      });
      return p;
    }, { maxWait: 10000, timeout: 15000 });
    createdProductIds.push(product.id);

    const listedBefore = await listAdminProducts({ q: uniqueName });
    assert.equal(listedBefore.length, 1);
    assert.equal(listedBefore[0].canDelete, false);

    const res = await deleteOrDeactivateProduct(product.id);
    assert.equal(res.kind, "deactivated");
    if (res.kind === "deactivated") {
      assert.equal(res.item.isActive, false);
      assert.equal(res.item.canDelete, false);
    }

    const dbProduct = await prisma.products.findUnique({ where: { id: product.id } });
    assert.ok(dbProduct);
    assert.equal(dbProduct.is_active, false);

    const movementsAfter = await prisma.stock_movements.findMany({
      where: { product_id: product.id },
      orderBy: { id: "asc" },
    });
    assert.equal(movementsAfter.length, 2);
    assert.equal(movementsAfter[1].reason, "ZZ-TEST-Koreksi-Pecah");
  });

  test("produk dengan satu catatan restok ber-ref_type kosong dan alasan Pasokan pagi hanya dinonaktifkan", async () => {
    const { prisma } = await import("../src/lib/db");
    const { deleteOrDeactivateProduct, listAdminProducts } = await import(
      "../src/lib/products"
    );

    const uniqueName = `ZZ-TEST-Pasokan-Pagi-${Date.now()}`;
    const product = await prisma.$transaction(async (tx) => {
      const p = await tx.products.create({
        data: {
          name: uniqueName,
          price_per_kg: new Prisma.Decimal("30000"),
          cost_per_kg: new Prisma.Decimal("24000"),
          is_active: true,
        },
      });
      await tx.stocks.create({
        data: {
          product_id: p.id,
          qty_kg: new Prisma.Decimal("5.00"),
        },
      });
      await tx.stock_movements.create({
        data: {
          product_id: p.id,
          type: "restock",
          delta_kg: new Prisma.Decimal("5.00"),
          qty_after_kg: new Prisma.Decimal("5.00"),
          ref_type: null,
          reason: "Pasokan pagi",
          actor_id: null,
        },
      });
      return p;
    }, { maxWait: 10000, timeout: 15000 });
    createdProductIds.push(product.id);

    const listedBefore = await listAdminProducts({ q: uniqueName });
    assert.equal(listedBefore.length, 1);
    assert.equal(listedBefore[0].canDelete, false);

    const res = await deleteOrDeactivateProduct(product.id);
    assert.equal(res.kind, "deactivated");
    if (res.kind === "deactivated") {
      assert.equal(res.item.isActive, false);
      assert.equal(res.item.canDelete, false);
    }

    const dbProduct = await prisma.products.findUnique({ where: { id: product.id } });
    assert.ok(dbProduct);
    assert.equal(dbProduct.is_active, false);

    const movCount = await prisma.stock_movements.count({ where: { product_id: product.id } });
    assert.equal(movCount, 1);
  });

  test("produk yang punya baris di transaction_items hanya dinonaktifkan", async () => {
    const { prisma } = await import("../src/lib/db");
    const { deleteOrDeactivateProduct } = await import("../src/lib/products");

    const stamp = Date.now();
    const { product, trx } = await prisma.$transaction(async (tx) => {
      const p = await tx.products.create({
        data: {
          name: `ZZ-TEST-Nonaktif-Trx-${stamp}`,
          price_per_kg: new Prisma.Decimal("30000"),
          cost_per_kg: new Prisma.Decimal("24000"),
          is_active: true,
        },
      });
      await tx.stocks.create({
        data: {
          product_id: p.id,
          qty_kg: new Prisma.Decimal("9.00"),
        },
      });
      const t = await tx.transactions.create({
        data: {
          trx_no: `ZZ-TEST-TRX-${stamp}`,
          source: "pos",
          status: "completed",
          sold_at: new Date(),
          subtotal: new Prisma.Decimal("30000"),
          shipping_fee: new Prisma.Decimal("0"),
          total: new Prisma.Decimal("30000"),
          paid_amount: new Prisma.Decimal("30000"),
          change_amount: new Prisma.Decimal("0"),
          cashier_id: null,
        },
      });
      await tx.transaction_items.create({
        data: {
          transaction_id: t.id,
          product_id: p.id,
          product_name: p.name,
          qty_kg: new Prisma.Decimal("1.00"),
          unit_price: new Prisma.Decimal("30000"),
          unit_cost: new Prisma.Decimal("24000"),
          line_total: new Prisma.Decimal("30000"),
        },
      });
      return { product: p, trx: t };
    }, { maxWait: 10000, timeout: 15000 });
    createdProductIds.push(product.id);
    createdTransactionIds.push(trx.id);

    const res = await deleteOrDeactivateProduct(product.id);
    assert.equal(res.kind, "deactivated");
    if (res.kind === "deactivated") {
      assert.equal(res.item.isActive, false);
      assert.equal(res.item.hasTransactions, true);
    }

    const dbProduct = await prisma.products.findUnique({ where: { id: product.id } });
    assert.ok(dbProduct);
    assert.equal(dbProduct.is_active, false);
  });

  test("ubah cepat harga jual dan harga pokok lewat PATCH /api/v1/products/[id] hanya untuk admin", async () => {
    const { prisma } = await import("../src/lib/db");
    const { SESSION_COOKIE_NAME, signSessionToken } = await import(
      "../src/lib/auth"
    );
    const { PATCH: patchProduct } = await import(
      "../src/app/api/v1/products/[id]/route"
    );

    const product = await prisma.$transaction(async (tx) => {
      const p = await tx.products.create({
        data: {
          name: `ZZ-TEST-UbahCepatHarga-${Date.now()}`,
          price_per_kg: new Prisma.Decimal("30000"),
          cost_per_kg: new Prisma.Decimal("24000"),
          is_active: true,
        },
      });
      await tx.stocks.create({
        data: { product_id: p.id, qty_kg: new Prisma.Decimal("5.00") },
      });
      return p;
    });
    createdProductIds.push(product.id);

    const adminUser = await prisma.users.findFirst({
      where: { role: "admin", is_active: true },
      select: { id: true },
    });
    const cashierUser = await prisma.users.findFirst({
      where: { role: "cashier", is_active: true },
      select: { id: true },
    });

    const ctx = { params: Promise.resolve({ id: product.id.toString() }) };

    if (cashierUser) {
      const cashierToken = await signSessionToken({
        id: cashierUser.id,
        role: "cashier",
      });
      const forbiddenRes = await patchProduct(
        new Request(`http://localhost:3000/api/v1/products/${product.id}`, {
          method: "PATCH",
          headers: {
            host: "localhost:3000",
            origin: "http://localhost:3000",
            cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(cashierToken)}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ pricePerKg: "32000", costPerKg: "25000" }),
        }),
        ctx,
      );
      assert.equal(forbiddenRes.status, 403);
    }

    if (adminUser) {
      const adminToken = await signSessionToken({
        id: adminUser.id,
        role: "admin",
      });
      const adminCookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(adminToken)}`;

      const badRes = await patchProduct(
        new Request(`http://localhost:3000/api/v1/products/${product.id}`, {
          method: "PATCH",
          headers: {
            host: "localhost:3000",
            origin: "http://localhost:3000",
            cookie: adminCookie,
            "content-type": "application/json",
          },
          body: JSON.stringify({ pricePerKg: "32000.5", costPerKg: "25000" }),
        }),
        ctx,
      );
      assert.equal(badRes.status, 400);

      const okRes = await patchProduct(
        new Request(`http://localhost:3000/api/v1/products/${product.id}`, {
          method: "PATCH",
          headers: {
            host: "localhost:3000",
            origin: "http://localhost:3000",
            cookie: adminCookie,
            "content-type": "application/json",
          },
          body: JSON.stringify({ pricePerKg: "32500", costPerKg: "26000" }),
        }),
        ctx,
      );
      assert.equal(okRes.status, 200);
      const body = (await okRes.json()) as {
        item: { pricePerKg: string; costPerKg: string; isActive: boolean };
      };
      assert.equal(body.item.pricePerKg, "32500");
      assert.equal(body.item.costPerKg, "26000");
      assert.equal(body.item.isActive, true);
    }
  });
});
