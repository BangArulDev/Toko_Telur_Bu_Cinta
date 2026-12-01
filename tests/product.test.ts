import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { canAccessRoute } from "../src/lib/auth";
import { formatKg, formatRupiah } from "../src/lib/format";
import {
  createProductSchema,
  updateProductSchema,
} from "../src/lib/validation/product";
import { proxy } from "../src/proxy";

test("validasi tambah produk menerima input lengkap dan menolak kolom wajib kosong, huruf, atau negatif", () => {
  const valid = createProductSchema.safeParse({
    name: "Telur Ayam Kampung",
    pricePerKg: "55000",
    costPerKg: "48000",
    initialStockKg: "10,5",
    category: "",
    description: "",
    photoUrl: "",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.name, "Telur Ayam Kampung");
    assert.equal(valid.data.pricePerKg, "55000");
    assert.equal(valid.data.costPerKg, "48000");
    assert.equal(valid.data.initialStockKg, "10.50");
    assert.equal(valid.data.category, null);
    assert.equal(valid.data.description, null);
    assert.equal(valid.data.photoUrl, null);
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

  for (const badCost of ["", "abc", "-1000", "24000.5"]) {
    const res = createProductSchema.safeParse({
      name: "Telur Uji",
      pricePerKg: "30000",
      costPerKg: badCost,
      initialStockKg: "10",
    });
    assert.equal(res.success, false, `costPerKg "${badCost}" harus ditolak`);
  }

  for (const badStock of ["", "abc", "-1", "10.123"]) {
    const res = createProductSchema.safeParse({
      name: "Telur Uji",
      pricePerKg: "30000",
      costPerKg: "24000",
      initialStockKg: badStock,
    });
    assert.equal(res.success, false, `initialStockKg "${badStock}" harus ditolak`);
  }
});

test("validasi ubah produk mewajibkan harga pokok valid dan tidak memakai stok awal", () => {
  const validEdit = updateProductSchema.safeParse({
    name: "Telur Ayam Ras",
    pricePerKg: "28000",
    costPerKg: "24000",
    photoUrl: "/icons/icon-192.png",
    isActive: true,
  });
  assert.equal(validEdit.success, true);

  for (const badCost of ["", "huruf", "-1"]) {
    const invalidEdit = updateProductSchema.safeParse({
      name: "Telur Ayam Ras",
      pricePerKg: "28000",
      costPerKg: badCost,
    });
    assert.equal(invalidEdit.success, false, `ubah costPerKg "${badCost}" harus ditolak`);
  }

  const badPhoto = updateProductSchema.safeParse({
    name: "Telur Ayam Ras",
    pricePerKg: "28000",
    costPerKg: "24000",
    photoUrl: "javascript:alert(1)",
  });
  assert.equal(badPhoto.success, false);
});

test("format Rupiah dan kg menggunakan Decimal dan koma desimal", () => {
  assert.equal(formatRupiah("28000"), "Rp28.000");
  assert.equal(formatRupiah("0"), "Rp0");
  assert.equal(formatKg("10"), "10,00 kg");
  assert.equal(formatKg("1.5"), "1,50 kg");
  assert.equal(formatKg("0.25"), "0,25 kg");
});

test("halaman /admin/produk dan API /api/v1/products hanya untuk admin", async () => {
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
});
