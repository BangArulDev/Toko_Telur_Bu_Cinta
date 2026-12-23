import type { BankAccountInfo } from "./online-cart";

export type PaymentMethod = "cod" | "bank_transfer";

export type PaymentMethodFlags = {
  cod: boolean;
  bankTransfer: boolean;
};

/** Membaca store_settings "payment_methods"; metode aktif kecuali diatur false. */
export function parsePaymentMethodsSetting(value: unknown): PaymentMethodFlags {
  const raw =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  return {
    cod: raw.cod !== false,
    bankTransfer: raw.bank_transfer !== false,
  };
}

export function isBankAccountComplete(bank: BankAccountInfo): boolean {
  return [bank.bank, bank.accountNo, bank.accountName].every(
    (part) => part.trim().length > 0,
  );
}

/** Metode yang boleh dipakai pembeli; transfer butuh rekening lengkap. */
export function listAvailablePaymentMethods(
  flags: PaymentMethodFlags,
  bank: BankAccountInfo,
): PaymentMethod[] {
  const methods: PaymentMethod[] = [];
  if (flags.cod) methods.push("cod");
  if (flags.bankTransfer && isBankAccountComplete(bank)) {
    methods.push("bank_transfer");
  }
  return methods;
}
