import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";
import { writeAudit } from "./audit";
import {
  ORDER_NOTIFICATION_KEY,
  parseOrderNotificationNumber,
} from "./order-notification";
import { parseBankAccountSetting, parsePayDeadlineHours } from "./orders";
import { parsePaymentMethodsSetting } from "./payment-methods";
import { parseGlobalThresholdValue } from "./stocks";
import { type AdminSettingsInput } from "./validation/admin-order";

export type AdminStoreSettingsDto = {
  storeName: string;
  storeAddress: string;
  storePhone: string;
  openingHours: string;
  payDeadlineHours: number;
  bankName: string;
  bankAccountNo: string;
  bankAccountName: string;
  codEnabled: boolean;
  bankTransferEnabled: boolean;
  lowStockThresholdKg: string;
  orderNotificationPhone: string;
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
          "opening_hours",
          "pay_deadline_hours",
          ORDER_NOTIFICATION_KEY,
        ],
      },
    },
    select: { key: true, value: true },
  });

  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const profileObj = readObject(byKey.get("store_profile"));
  const bank = parseBankAccountSetting(rows);
  const openingHours = readObject(byKey.get("opening_hours")).text;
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
    openingHours: typeof openingHours === "string" ? openingHours : "",
    payDeadlineHours: parsePayDeadlineHours(rows),
    bankName: bank.bank,
    bankAccountNo: bank.accountNo,
    bankAccountName: bank.accountName,
    codEnabled: methods.cod,
    bankTransferEnabled: methods.bankTransfer,
    lowStockThresholdKg: thresholdDec.toFixed(2),
    orderNotificationPhone: parseOrderNotificationNumber(
      byKey.get(ORDER_NOTIFICATION_KEY),
    ),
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
        kg: thresholdDec.toFixed(2),
      };

      const nextValues: Record<string, Prisma.InputJsonObject> = {
        store_profile: nextStoreProfile,
        bank_account: nextBankAccount,
        low_stock_threshold: nextLowStockThreshold,
        payment_methods: nextPaymentMethods,
        opening_hours: { text: params.input.openingHours },
        pay_deadline_hours: { hours: params.input.payDeadlineHours },
        [ORDER_NOTIFICATION_KEY]: {
          whatsapp: params.input.orderNotificationPhone,
        },
      };
      for (const [key, value] of Object.entries(nextValues)) {
        await tx.store_settings.upsert({
          where: { key },
          update: { value, updated_by: params.actorUserId },
          create: { key, value, updated_by: params.actorUserId },
        });
      }
      await writeAudit(tx, {
        action: "settings.update",
        userId: params.actorUserId,
        entity: "store_settings",
        entityId: "store",
        subject: "",
      });

      return getAdminStoreSettings(tx as unknown as typeof prisma);
    },
    { maxWait: 10000, timeout: 15000 },
  );
}
