import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";
import { formatKg } from "./format";
import { isLowStock } from "./low-stock";
import {
  type BankAccountInfo,
  MAX_ORDERS_PER_PHONE_PER_HOUR,
  MAX_PENDING_ORDERS_PER_PHONE,
  type OnlineOrderReceiptDto,
  type PublicProductDto,
} from "./online-cart";
import {
  listAvailablePaymentMethods,
  parsePaymentMethodsSetting,
  type PaymentMethod,
} from "./payment-methods";
import { findDuplicateOrder } from "./order-duplicate";
import { expireOverdueOrdersOnVisit } from "./order-expiry";
import { calculatePosTotals } from "./pos-calc";
import { getLowStockThresholdKg } from "./stocks";
import { parseAndNormalizeIndonesianPhone } from "./validation/order";

const ZERO_KG = new Decimal("0.00");
const DEFAULT_PAY_DEADLINE_HOURS = 24;

export async function listPublicActiveProducts(): Promise<PublicProductDto[]> {
  const [thresholdKg, rows] = await Promise.all([
    getLowStockThresholdKg(),
    prisma.products.findMany({
    where: { is_active: true },
    select: {
      id: true,
      name: true,
      category: true,
      description: true,
      price_per_kg: true,
      photo_url: true,
      stocks: { select: { qty_kg: true, threshold_kg: true } },
    },
    orderBy: { id: "asc" },
  }),
  ]);

  return rows.map((row) => {
    const qtyKg = (
      row.stocks ? new Decimal(row.stocks.qty_kg.toString()) : ZERO_KG
    ).toFixed(2);
    return {
      id: row.id.toString(),
      name: row.name,
      category: row.category,
      description: row.description,
      pricePerKg: new Decimal(row.price_per_kg.toString()).toFixed(0),
      qtyKg,
      isLowStock: isLowStock(
        {
          isActive: true,
          qtyKg,
          thresholdKg: row.stocks?.threshold_kg?.toString() ?? null,
        },
        thresholdKg.toString(),
      ),
      photoUrl: row.photo_url,
    };
  });
}

export function parseBankAccountSetting(
  rows: Array<{ key: string; value: unknown }>,
): BankAccountInfo {
  const row = rows.find((item) => item.key === "bank_account");
  const raw =
    row?.value && typeof row.value === "object" && !Array.isArray(row.value)
      ? (row.value as Record<string, unknown>)
      : null;

  return {
    bank: raw && typeof raw.bank === "string" ? raw.bank.trim() : "",
    accountNo: raw && typeof raw.account_no === "string" ? raw.account_no.trim() : "",
    accountName: raw && typeof raw.account_name === "string" ? raw.account_name.trim() : "",
  };
}

export function parsePayDeadlineHours(
  rows: Array<{ key: string; value: unknown }>,
): number {
  const row = rows.find((item) => item.key === "pay_deadline_hours");
  const raw =
    row?.value && typeof row.value === "object" && !Array.isArray(row.value)
      ? (row.value as Record<string, unknown>)
      : null;

  const hoursVal = raw?.hours;
  const parsed =
    typeof hoursVal === "number"
      ? hoursVal
      : typeof hoursVal === "string"
        ? Number(hoursVal)
        : NaN;

  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 24 * 30) {
    return DEFAULT_PAY_DEADLINE_HOURS;
  }
  return parsed;
}

type StoreSettingRow = { key: string; value: unknown };

function resolveAvailablePaymentMethods(rows: StoreSettingRow[]): PaymentMethod[] {
  const methodsRow = rows.find((item) => item.key === "payment_methods");
  return listAvailablePaymentMethods(
    parsePaymentMethodsSetting(methodsRow?.value),
    parseBankAccountSetting(rows),
  );
}

export async function getAvailablePaymentMethods(): Promise<PaymentMethod[]> {
  const rows = await prisma.store_settings.findMany({
    where: { key: { in: ["payment_methods", "bank_account"] } },
    select: { key: true, value: true },
  });
  return resolveAvailablePaymentMethods(rows);
}

export type CreateOnlineOrderResult =
  | { kind: "empty_items"; message: string }
  | { kind: "invalid_phone"; message: string }
  | { kind: "too_many_pending"; message: string }
  | { kind: "too_many_recent"; message: string }
  | { kind: "payment_unavailable"; message: string }
  | { kind: "not_found"; message: string }
  | { kind: "inactive_product"; message: string }
  | { kind: "insufficient_stock"; message: string }
  | { kind: "price_changed"; message: string }
  /** `isNew` false jika kiriman ulang dari pesanan yang sudah tersimpan. */
  | { kind: "ok"; order: OnlineOrderReceiptDto; isNew: boolean };

class OnlineOrderAbortError extends Error {
  readonly result: Exclude<CreateOnlineOrderResult, { kind: "ok" }>;

  constructor(result: Exclude<CreateOnlineOrderResult, { kind: "ok" }>) {
    super(result.message);
    this.result = result;
  }
}

export async function createOnlineOrder(
  params: {
    /** `seenPricePerKg`: harga yang dilihat pembeli, hanya untuk mendeteksi perubahan. */
    items: { productId: bigint; qtyKg: string; seenPricePerKg?: string }[];
    customerName: string;
    customerPhone: string;
    shipAddress: string;
    customerNote: string | null;
    paymentMethod: PaymentMethod;
  },
  options?: {
    counterScope?: string;
    /** Untuk tes: menggantikan baris store_settings pembayaran. */
    paymentSettings?: StoreSettingRow[];
    afterStockUpdateHook?: (tx: Prisma.TransactionClient) => Promise<void>;
  },
): Promise<CreateOnlineOrderResult> {
  if (params.items.length === 0) {
    return {
      kind: "empty_items",
      message: "Keranjang belanja tidak boleh kosong.",
    };
  }

  const normalizedPhone = parseAndNormalizeIndonesianPhone(params.customerPhone);
  if (!normalizedPhone) {
    return {
      kind: "invalid_phone",
      message:
        "Nomor telepon wajib diawali 08, 62, atau +62 dengan 9 sampai 12 digit setelah kode negara.",
    };
  }

  const uniqueProductIds = Array.from(
    new Set(params.items.map((item) => item.productId)),
  ).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const counterScope = options?.counterScope ?? "order";

  // Pesanan lama yang lewat batas waktu tidak boleh menahan stok atau jatah pesanan
  await expireOverdueOrdersOnVisit({ force: true });

  try {
    return await prisma.$transaction(
      async (tx) => {
        // Kunci transaksi berdasarkan nomor telepon terformat agar batas 3 pending_payment tidak tembus serentak
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${normalizedPhone}))`;

        const settingsRows: StoreSettingRow[] =
          options?.paymentSettings ??
          (await tx.store_settings.findMany({
            where: {
              key: { in: ["pay_deadline_hours", "bank_account", "payment_methods"] },
            },
            select: { key: true, value: true },
          }));
        const bankAccount = parseBankAccountSetting(settingsRows);

        const duplicate = await findDuplicateOrder(
          tx,
          { ...params, customerPhone: normalizedPhone },
          bankAccount,
        );
        if (duplicate) return { kind: "ok", order: duplicate, isNew: false };

        const pendingCount = await tx.online_orders.count({
          where: {
            customer_phone: normalizedPhone,
            status: "pending_payment",
          },
        });
        if (pendingCount >= MAX_PENDING_ORDERS_PER_PHONE) {
          throw new OnlineOrderAbortError({
            kind: "too_many_pending",
            message: `Nomor telepon ini sudah memiliki ${MAX_PENDING_ORDERS_PER_PHONE} pesanan yang menunggu pembayaran. Silakan selesaikan pesanan sebelumnya terlebih dahulu.`,
          });
        }

        const lastHourCount = await tx.online_orders.count({
          where: {
            customer_phone: normalizedPhone,
            created_at: { gte: new Date(Date.now() - 60 * 60 * 1000) },
          },
        });
        if (lastHourCount >= MAX_ORDERS_PER_PHONE_PER_HOUR) {
          throw new OnlineOrderAbortError({
            kind: "too_many_recent",
            message: `Nomor telepon ini sudah membuat ${MAX_ORDERS_PER_PHONE_PER_HOUR} pesanan dalam satu jam terakhir. Silakan coba lagi nanti atau hubungi toko.`,
          });
        }

        if (
          !resolveAvailablePaymentMethods(settingsRows).includes(
            params.paymentMethod,
          )
        ) {
          throw new OnlineOrderAbortError({
            kind: "payment_unavailable",
            message:
              "Metode pembayaran yang dipilih sedang tidak tersedia. Silakan pilih metode lain.",
          });
        }

        // Kunci baris stocks berurutan per product_id ASC agar tidak deadlock
        await tx.$queryRaw<{ product_id: bigint }[]>`
          SELECT product_id FROM stocks
          WHERE product_id IN (${Prisma.join(uniqueProductIds)})
          ORDER BY product_id ASC
          FOR UPDATE
        `;

        const productRows = await tx.products.findMany({
          where: { id: { in: uniqueProductIds } },
          select: {
            id: true,
            name: true,
            price_per_kg: true,
            cost_per_kg: true,
            is_active: true,
            stocks: { select: { qty_kg: true } },
          },
        });

        const productMap = new Map(productRows.map((p) => [p.id.toString(), p]));

        for (const pid of uniqueProductIds) {
          const prod = productMap.get(pid.toString());
          if (!prod || !prod.stocks) {
            throw new OnlineOrderAbortError({
              kind: "not_found",
              message: "Salah satu produk tidak ditemukan.",
            });
          }
          if (!prod.is_active) {
            throw new OnlineOrderAbortError({
              kind: "inactive_product",
              message: `Produk "${prod.name}" sedang tidak tersedia.`,
            });
          }
        }

        for (const item of params.items) {
          const prod = productMap.get(item.productId.toString())!;
          if (
            item.seenPricePerKg !== undefined &&
            !new Decimal(item.seenPricePerKg).equals(prod.price_per_kg.toString())
          ) {
            throw new OnlineOrderAbortError({
              kind: "price_changed",
              message:
                "Harga baru saja berubah. Periksa kembali total pesanan, lalu tekan Buat Pesanan lagi.",
            });
          }
        }

        // Hitung subtotal & total hanya dari harga database, pembulatan satu kali
        const calcLines = params.items.map((item) => {
          const prod = productMap.get(item.productId.toString())!;
          return {
            qtyKg: item.qtyKg,
            unitPrice: prod.price_per_kg.toString(),
          };
        });
        const totals = calculatePosTotals(calcLines);

        // Agregasi kuantitas per productId
        const qtyByProductId = new Map<string, Decimal>();
        for (const item of params.items) {
          const key = item.productId.toString();
          const current = qtyByProductId.get(key) ?? ZERO_KG;
          qtyByProductId.set(key, current.plus(item.qtyKg));
        }

        const stockAfterByProductId = new Map<
          string,
          { deltaKg: Decimal; qtyAfterKg: string }
        >();

        for (const pid of uniqueProductIds) {
          const key = pid.toString();
          const prod = productMap.get(key)!;
          const totalQtyNeeded = qtyByProductId.get(key)!;
          const qtyNeededStr = totalQtyNeeded.toFixed(2);

          const updatedRows = await tx.$queryRaw<{ qty_after_kg: string }[]>`
            UPDATE stocks
            SET qty_kg = qty_kg - CAST(${qtyNeededStr} AS NUMERIC(12,2))
            WHERE product_id = ${pid}
              AND qty_kg >= CAST(${qtyNeededStr} AS NUMERIC(12,2))
            RETURNING qty_kg::text AS qty_after_kg
          `;

          if (updatedRows.length === 0) {
            const remainingStr = formatKg(prod.stocks!.qty_kg.toString());
            throw new OnlineOrderAbortError({
              kind: "insufficient_stock",
              message: `Stok "${prod.name}" tidak mencukupi. Stok hanya ${remainingStr}.`,
            });
          }

          stockAfterByProductId.set(key, {
            deltaKg: totalQtyNeeded.negated(),
            qtyAfterKg: new Decimal(updatedRows[0].qty_after_kg).toFixed(2),
          });
        }

        if (options?.afterStockUpdateHook) {
          await options.afterStockUpdateHook(tx);
        }

        const payDeadlineHours = parsePayDeadlineHours(settingsRows);
        const now = new Date();
        const payBefore = new Date(now.getTime() + payDeadlineHours * 60 * 60 * 1000);

        const counterRows = await tx.$queryRaw<{ ymd: string; last_no: number }[]>`
          INSERT INTO daily_counters (scope, day, last_no)
          VALUES (${counterScope}, (now() AT TIME ZONE 'Asia/Jakarta')::date, 1)
          ON CONFLICT (scope, day)
          DO UPDATE SET last_no = daily_counters.last_no + 1
          RETURNING to_char(day, 'YYYYMMDD') AS ymd, last_no
        `;

        const orderNo = `TLR-${counterRows[0].ymd}-${String(counterRows[0].last_no).padStart(4, "0")}`;

        const createdTrx = await tx.transactions.create({
          data: {
            trx_no: orderNo,
            source: "online",
            status: "pending",
            sold_at: null,
            subtotal: new Prisma.Decimal(totals.subtotal),
            shipping_fee: new Prisma.Decimal("0"),
            total: new Prisma.Decimal(totals.total),
            paid_amount: null,
            change_amount: null,
            cashier_id: null,
            customer_id: null,
          },
          select: { id: true, created_at: true },
        });

        await tx.transaction_items.createMany({
          data: params.items.map((item, idx) => {
            const prod = productMap.get(item.productId.toString())!;
            return {
              transaction_id: createdTrx.id,
              product_id: item.productId,
              product_name: prod.name,
              qty_kg: new Prisma.Decimal(item.qtyKg),
              unit_price: prod.price_per_kg,
              unit_cost: prod.cost_per_kg,
              line_total: new Prisma.Decimal(totals.lineTotals[idx]),
            };
          }),
        });

        const createdOrder = await tx.online_orders.create({
          data: {
            transaction_id: createdTrx.id,
            order_no: orderNo,
            status: "pending_payment",
            fulfillment: "delivery",
            customer_name: params.customerName,
            customer_phone: normalizedPhone,
            ship_recipient: params.customerName,
            ship_address: params.shipAddress,
            note: params.customerNote,
            pay_before: payBefore,
          },
          select: { id: true, created_at: true },
        });

        await tx.payments.create({
          data: {
            transaction_id: createdTrx.id,
            method: params.paymentMethod,
            amount: new Prisma.Decimal(totals.total),
            status: "pending",
          },
        });

        await tx.order_status_history.create({
          data: {
            order_id: createdOrder.id,
            from_status: null,
            to_status: "pending_payment",
            actor_id: null,
            actor_type: "customer",
          },
        });

        await tx.stock_movements.createMany({
          data: uniqueProductIds.map((pid) => {
            const stockUpdate = stockAfterByProductId.get(pid.toString())!;
            return {
              product_id: pid,
              type: "online_order",
              delta_kg: new Prisma.Decimal(stockUpdate.deltaKg.toFixed(2)),
              qty_after_kg: new Prisma.Decimal(stockUpdate.qtyAfterKg),
              ref_type: "online_order",
              ref_id: createdTrx.id,
              reason: null,
              actor_id: null,
            };
          }),
        });

        return {
          kind: "ok",
          isNew: true,
          order: {
            id: createdOrder.id.toString(),
            orderNo,
            status: "pending_payment",
            paymentMethod: params.paymentMethod,
            customerName: params.customerName,
            customerPhone: normalizedPhone,
            shipAddress: params.shipAddress,
            customerNote: params.customerNote,
            subtotal: totals.subtotal,
            shippingFee: "0",
            total: totals.total,
            totalQtyKg: totals.totalQtyKg,
            payBefore: payBefore.toISOString(),
            createdAt: createdOrder.created_at.toISOString(),
            items: params.items.map((item, idx) => {
              const prod = productMap.get(item.productId.toString())!;
              return {
                productId: item.productId.toString(),
                productName: prod.name,
                qtyKg: item.qtyKg,
                unitPrice: new Decimal(prod.price_per_kg.toString()).toFixed(0),
                lineTotal: totals.lineTotals[idx],
              };
            }),
            bankAccount,
          },
        };
      },
      { maxWait: 10000, timeout: 15000 },
    );
  } catch (error) {
    if (error instanceof OnlineOrderAbortError) {
      return error.result;
    }
    throw error;
  }
}
