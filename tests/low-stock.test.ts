import assert from "node:assert/strict";
import test from "node:test";
import { isLowStock } from "../src/lib/low-stock";

test("stok sedikit memakai ambang produk, lalu ambang bawaan, dan mengabaikan produk nonaktif", () => {
  const base = { isActive: true, qtyKg: "5.00", thresholdKg: null };

  assert.equal(isLowStock(base, "5.00"), true, "tepat di ambang");
  assert.equal(isLowStock({ ...base, qtyKg: "5.01" }, "5.00"), false);
  assert.equal(isLowStock({ ...base, qtyKg: "0.00" }, "5.00"), true);
  assert.equal(isLowStock({ ...base, isActive: false }, "5.00"), false);

  // Ambang khusus produk mengalahkan ambang bawaan, termasuk nilai 0
  assert.equal(isLowStock({ ...base, thresholdKg: "4.00" }, "5.00"), false);
  assert.equal(
    isLowStock({ ...base, qtyKg: "7.50", thresholdKg: "8.00" }, "5.00"),
    true,
  );
  assert.equal(isLowStock({ ...base, thresholdKg: "0.00" }, "5.00"), false);

  // Dibandingkan sebagai angka desimal, bukan teks
  assert.equal(isLowStock({ ...base, qtyKg: "10.00" }, "9.00"), false);
});
