import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDemoResetDeleteOrder,
  DEMO_RESET_DELETE_ORDER,
  isHostConfirmationValid,
  isSeedProductName,
  isTestProductName,
  parseDatabaseHostname,
  parseDemoResetArgs,
} from "../src/lib/demo-reset-core";
import { INITIAL_STOCK_KG, SEED_PRODUCTS } from "../src/lib/seed-data";

test("urutan penghapusan mengikuti relasi dan tidak memuat tabel yang dilindungi", () => {
  const expected = [
    "order_status_history",
    "payments",
    "online_orders",
    "transaction_items",
    "transactions",
    "stock_movements",
    "daily_counters",
  ];

  assert.deepEqual(buildDemoResetDeleteOrder(), expected);
  assert.deepEqual([...DEMO_RESET_DELETE_ORDER], expected);
  for (const protectedTable of ["users", "products", "store_settings"]) {
    assert.equal(
      (expected as readonly string[]).includes(protectedTable),
      false,
    );
  }

  const copy = buildDemoResetDeleteOrder();
  copy.pop();
  assert.deepEqual([...DEMO_RESET_DELETE_ORDER], expected);
});

test("data seed tetap berisi tujuh produk dengan stok awal 10,00 kg", () => {
  assert.equal(SEED_PRODUCTS.length, 7);
  assert.equal(new Set(SEED_PRODUCTS.map((item) => item.name)).size, 7);
  assert.equal(INITIAL_STOCK_KG, "10.00");
  for (const item of SEED_PRODUCTS) {
    assert.equal(isSeedProductName(item.name), true);
    assert.equal(isTestProductName(item.name), false);
  }
});

test("hostname database diambil tanpa port, kredensial, path, atau query", () => {
  const databaseUrl =
    "postgresql://demo-user:super-secret-value@db.example.test:5432/toko?sslmode=require";
  assert.equal(parseDatabaseHostname(databaseUrl), "db.example.test");
  assert.equal(
    parseDatabaseHostname("postgres://user:rahasia@LOCALHOST:5432/toko"),
    "localhost",
  );
  assert.equal(
    parseDatabaseHostname("postgresql://user:rahasia@[2001:db8::1]:5432/toko"),
    "2001:db8::1",
  );
});

test("error hostname tidak membocorkan URL atau kredensial", () => {
  const secretUrl = "postgresql://user:jangan-bocor@[host-rusak";
  assert.throws(
    () => parseDatabaseHostname(secretUrl),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message.includes("jangan-bocor"), false);
      assert.equal(error.message.includes("postgresql://"), false);
      return true;
    },
  );
  assert.throws(() => parseDatabaseHostname("https://db.example.test/toko"));
  assert.throws(() => parseDatabaseHostname(""));
});

test("konfirmasi hanya menerima nama host yang sama, bukan kata sandi atau URL", () => {
  const expected = "db.example.test";

  assert.equal(isHostConfirmationValid("db.example.test", expected), true);
  assert.equal(isHostConfirmationValid("  DB.EXAMPLE.TEST.  ", expected), true);
  assert.equal(isHostConfirmationValid("", expected), false);
  assert.equal(isHostConfirmationValid("db.example", expected), false);
  assert.equal(isHostConfirmationValid("db.example.test:5432", expected), false);
  assert.equal(
    isHostConfirmationValid("postgresql://db.example.test/toko", expected),
    false,
  );
  assert.equal(isHostConfirmationValid("super-secret-value", expected), false);
  assert.equal(isHostConfirmationValid("db.example.test", ""), false);
});

test("flag CLI hanya menerima opsi reset yang didukung", () => {
  const defaults = parseDemoResetArgs([]);
  assert.deepEqual(defaults, {
    ok: true,
    options: {
      deleteTestProducts: false,
      withExamples: false,
      help: false,
    },
  });

  const all = parseDemoResetArgs([
    "--contoh",
    "--hapus-produk-uji",
    "--contoh",
  ]);
  assert.deepEqual(all, {
    ok: true,
    options: {
      deleteTestProducts: true,
      withExamples: true,
      help: false,
    },
  });

  const help = parseDemoResetArgs(["--help"]);
  assert.equal(help.ok, true);
  if (help.ok) {
    assert.equal(help.options.help, true);
  }

  const unknown = parseDemoResetArgs([
    "postgresql://user:jangan-bocor@db.example.test/toko",
  ]);
  assert.equal(unknown.ok, false);
  if (!unknown.ok) {
    assert.equal(unknown.message.includes("jangan-bocor"), false);
    assert.equal(unknown.message.includes("postgresql://"), false);
  }
});

test("produk uji hanya dikenali dari awalan yang disepakati", () => {
  assert.equal(isTestProductName("UJI-Produk Baru"), true);
  assert.equal(isTestProductName("ZZ-TEST-123"), true);
  assert.equal(isTestProductName("UJI-"), true);

  assert.equal(isTestProductName("Uji-Produk Baru"), false);
  assert.equal(isTestProductName("ZZ-TESTING"), false);
  assert.equal(isTestProductName("ZZ-TEST"), false);
  assert.equal(isTestProductName("Produk UJI-1"), false);
  assert.equal(isTestProductName(" UJI-Produk"), false);
  assert.equal(isTestProductName(""), false);
  assert.equal(isTestProductName("Telur Ayam 1 kg"), false);
});
