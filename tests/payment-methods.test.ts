import assert from "node:assert/strict";
import test from "node:test";
import {
  isBankAccountComplete,
  listAvailablePaymentMethods,
  parsePaymentMethodsSetting,
} from "../src/lib/payment-methods";
import { adminSettingsSchema } from "../src/lib/validation/admin-order";

const COMPLETE_BANK = {
  bank: "BRI",
  accountNo: "0123456789",
  accountName: "Bu Cinta",
};

const BASE_SETTINGS = {
  storeName: "Toko Telur Bu Cinta",
  storeAddress: "",
  storePhone: "",
  bankName: "BRI",
  bankAccountNo: "0123456789",
  bankAccountName: "Bu Cinta",
  codEnabled: true,
  bankTransferEnabled: true,
  lowStockThresholdKg: "5",
  payDeadlineHours: 24,
  openingHours: "",
  orderNotificationPhone: "",
};

test("metode bayar aktif secara bawaan dan hanya mati jika diatur false", () => {
  for (const value of [undefined, null, [], "x", {}]) {
    assert.deepEqual(parsePaymentMethodsSetting(value), {
      cod: true,
      bankTransfer: true,
    });
  }
  assert.deepEqual(
    parsePaymentMethodsSetting({ cod: false, bank_transfer: true }),
    { cod: false, bankTransfer: true },
  );
});

test("transfer hanya tersedia jika aktif dan rekening lengkap", () => {
  const on = { cod: true, bankTransfer: true };
  assert.deepEqual(listAvailablePaymentMethods(on, COMPLETE_BANK), [
    "cod",
    "bank_transfer",
  ]);
  for (const key of ["bank", "accountNo", "accountName"] as const) {
    const incomplete = { ...COMPLETE_BANK, [key]: "  " };
    assert.equal(isBankAccountComplete(incomplete), false);
    assert.deepEqual(listAvailablePaymentMethods(on, incomplete), ["cod"]);
  }
  assert.deepEqual(
    listAvailablePaymentMethods({ cod: false, bankTransfer: true }, COMPLETE_BANK),
    ["bank_transfer"],
  );
  assert.deepEqual(
    listAvailablePaymentMethods({ cod: true, bankTransfer: false }, COMPLETE_BANK),
    ["cod"],
  );
});

test("pengaturan menolak transfer aktif dengan rekening kosong dan semua metode nonaktif", () => {
  assert.equal(adminSettingsSchema.safeParse(BASE_SETTINGS).success, true);

  for (const field of ["bankName", "bankAccountNo", "bankAccountName"]) {
    const res = adminSettingsSchema.safeParse({ ...BASE_SETTINGS, [field]: " " });
    assert.equal(res.success, false, `${field} kosong harus ditolak`);
    if (!res.success) {
      assert.deepEqual(res.error.issues.map((i) => i.path.join(".")), [field]);
    }
  }

  // Rekening boleh kosong selama transfer dinonaktifkan
  assert.equal(
    adminSettingsSchema.safeParse({
      ...BASE_SETTINGS,
      bankName: "",
      bankAccountNo: "",
      bankAccountName: "",
      bankTransferEnabled: false,
    }).success,
    true,
  );

  const allOff = adminSettingsSchema.safeParse({
    ...BASE_SETTINGS,
    codEnabled: false,
    bankTransferEnabled: false,
  });
  assert.equal(allOff.success, false);
  if (!allOff.success) {
    assert.equal(allOff.error.issues[0]?.path.join("."), "paymentMethods");
  }

  assert.equal(
    adminSettingsSchema.safeParse({ ...BASE_SETTINGS, codEnabled: "ya" }).success,
    false,
  );
});
