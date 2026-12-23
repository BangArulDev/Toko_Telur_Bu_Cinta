import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";
import { parseBankAccountSetting } from "./orders";
import { parsePaymentMethodsSetting } from "./payment-methods";
import { parseGlobalThresholdValue } from "./stocks";
import { type AdminSettingsInput } from "./validation/admin-order";

export type AdminStoreSettingsDto = {
  storeName: string;
  storeAddress: string;
  storePhone: string;
  bankName: string;
  bankAccountNo: string;
  bankAccountName: string;
  codEnabled: boolean;
  bankTransferEnabled: boolean;
  lowStockThresholdKg: string;
};

function readObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

export async function getAdminStoreSettings(
  db: typeof prisma = prisma,
): Promise<AdminStoreSettingsDto> {
  const rows = await db.store_settings.findMany({
    where: {
      key: {
        in: [
          "store_profile",
          "bank_account",
          "low_stock_threshold",
          "payment_methods",
        ],
      },
    },
    select: { key: true, value: true },
  });

  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const profileObj = readObject(byKey.get("store_profile"));
  const bank = parseBankAccountSetting(rows);
  const methods = parsePaymentMethodsSetting(byKey.get("payment_methods"));
  const thresholdDec = parseGlobalThresholdValue(byKey.get("low_stock_threshold"));

  return {
    storeName:
      typeof profileObj.name === "string" && profileObj.name.trim()
        ? profileObj.name.trim()
        : "Toko Telur Bu Cinta",
    storeAddress:
      typeof profileObj.address === "string" ? profileObj.address.trim() : "",
    storePhone:
      typeof profileObj.phone === "string" ? profileObj.phone.trim() : "",
    bankName: bank.bank,
    bankAccountNo: bank.accountNo,
    bankAccountName: bank.accountName,
    codEnabled: methods.cod,
    bankTransferEnabled: methods.bankTransfer,
    lowStockThresholdKg: thresholdDec.toFixed(2),
  };
}

export async function saveAdminStoreSettings(params: {
  input: AdminSettingsInput;
  actorUserId: string | null;
}): Promise<AdminStoreSettingsDto> {
  return prisma.$transaction(
    async (tx) => {
      const existingProfile = await tx.store_settings.findUnique({
        where: { key: "store_profile" },
        select: { value: true },
      });
      const existingMethods = await tx.store_settings.findUnique({
        where: { key: "payment_methods" },
        select: { value: true },
      });

      const currentProfileObj = readObject(existingProfile?.value);
      const nextStoreProfile: Prisma.InputJsonObject = {
        whatsapp:
          typeof currentProfileObj.whatsapp === "string"
            ? currentProfileObj.whatsapp
            : "",
        is_open:
          typeof currentProfileObj.is_open === "boolean"
            ? currentProfileObj.is_open
            : true,
        name: params.input.storeName,
        address: params.input.storeAddress,
        phone: params.input.storePhone,
      };

      const nextBankAccount: Prisma.InputJsonObject = {
        bank: params.input.bankName,
        account_no: params.input.bankAccountNo,
        account_name: params.input.bankAccountName,
      };

      const nextPaymentMethods = {
        ...readObject(existingMethods?.value),
        cod: params.input.codEnabled,
        bank_transfer: params.input.bankTransferEnabled,
      } as Prisma.InputJsonObject;

      const thresholdDec = new Decimal(params.input.lowStockThresholdKg);
      const nextLowStockThreshold: Prisma.InputJsonObject = {
        kg: Number(thresholdDec.toFixed(2)),
      };

      await tx.store_settings.upsert({
        where: { key: "store_profile" },
        update: {
          value: nextStoreProfile,
          updated_by: params.actorUserId,
        },
        create: {
          key: "store_profile",
          value: nextStoreProfile,
          updated_by: params.actorUserId,
        },
      });

      await tx.store_settings.upsert({
        where: { key: "bank_account" },
        update: {
          value: nextBankAccount,
          updated_by: params.actorUserId,
        },
        create: {
          key: "bank_account",
          value: nextBankAccount,
          updated_by: params.actorUserId,
        },
      });

      await tx.store_settings.upsert({
        where: { key: "low_stock_threshold" },
        update: {
          value: nextLowStockThreshold,
          updated_by: params.actorUserId,
        },
        create: {
          key: "low_stock_threshold",
          value: nextLowStockThreshold,
          updated_by: params.actorUserId,
        },
      });

      await tx.store_settings.upsert({
        where: { key: "payment_methods" },
        update: {
          value: nextPaymentMethods,
          updated_by: params.actorUserId,
        },
        create: {
          key: "payment_methods",
          value: nextPaymentMethods,
          updated_by: params.actorUserId,
        },
      });

      return getAdminStoreSettings(tx as unknown as typeof prisma);
    },
    { maxWait: 10000, timeout: 15000 },
  );
}
