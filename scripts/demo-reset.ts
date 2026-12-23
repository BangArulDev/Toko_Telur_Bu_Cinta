import dotenv from "dotenv";
import Decimal from "decimal.js";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { Prisma, type PrismaClient } from "../src/generated/prisma/client";
import {
  buildDemoResetDeleteOrder,
  isHostConfirmationValid,
  isSeedProductName,
  isTestProductName,
  parseDatabaseHostname,
  parseDemoResetArgs,
  TEST_PRODUCT_PREFIXES,
  type DemoResetOptions,
  type DemoResetTable,
} from "../src/lib/demo-reset-core";
import { getServerEnv } from "../src/lib/env";
import {
  INITIAL_STOCK_KG,
  SEED_PRODUCTS,
  SEED_PRODUCT_NAMES,
} from "../src/lib/seed-data";

dotenv.config({ path: ".env.local" });
dotenv.config();

const SEED_NAMES = [...SEED_PRODUCT_NAMES];
const INITIAL_STOCK = new Prisma.Decimal(INITIAL_STOCK_KG);

const RESET_LOCK_SQL = `
  LOCK TABLE
    "order_status_history",
    "payments",
    "online_orders",
    "transaction_items",
    "transactions",
    "stock_movements",
    "daily_counters",
    "stocks",
    "products"
  IN ACCESS EXCLUSIVE MODE
`;

class SafeDemoResetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SafeDemoResetError";
  }
}

type TableCounts = Record<DemoResetTable, number>;

type PreviewSummary = {
  counts: TableCounts;
  testProductsToDelete: number;
};

type ResetSummary = {
  deleted: TableCounts;
  seedProductsActivated: number;
  seedInitialMovements: number;
  nonSeedInitialMovements: number;
  nonSeedSkippedZeroStock: number;
  testProductsDeleted: number;
};

type DemoSummary = {
  posTransactions: { trxNo: string; total: string }[];
  onlineOrders: { orderNo: string; paymentMethod: "cod" | "bank_transfer" }[];
};

function emptyTableCounts(): TableCounts {
  return {
    order_status_history: 0,
    payments: 0,
    online_orders: 0,
    transaction_items: 0,
    transactions: 0,
    stock_movements: 0,
    daily_counters: 0,
  };
}

function printHelp(): void {
  console.log(
    [
      "Penggunaan: npm run demo:reset -- [opsi]",
      "",
      "Membersihkan data transaksi untuk demo, mereset stok produk seed,",
      "dan menulis ulang catatan stok awal untuk produk yang tersisa.",
      "",
      "Opsi:",
      "  --hapus-produk-uji  Hapus produk berawalan UJI- atau ZZ-TEST-",
      "  --contoh            Buat transaksi kasir dan pesanan online selesai hari ini",
      "  --help, -h          Tampilkan bantuan ini",
      "",
      "Konfirmasi nama host database wajib diketik sebelum data diubah.",
    ].join("\n"),
  );
}

async function countRowsInTable(
  tx: Prisma.TransactionClient,
  table: DemoResetTable,
): Promise<number> {
  const rows = await tx.$queryRaw<Array<{ count: number }>>(
    Prisma.sql`SELECT count(*)::int AS count FROM ${Prisma.raw(`"${table}"`)}`,
  );
  return rows[0]?.count ?? 0;
}

async function deleteAllRowsInTable(
  tx: Prisma.TransactionClient,
  table: DemoResetTable,
): Promise<number> {
  return tx.$executeRaw(
    Prisma.sql`DELETE FROM ${Prisma.raw(`"${table}"`)}`,
  );
}

async function findTestProducts(
  tx: Prisma.TransactionClient,
): Promise<Array<{ id: bigint; name: string }>> {
  const candidates = await tx.products.findMany({
    where: {
      OR: TEST_PRODUCT_PREFIXES.map((prefix) => ({
        name: { startsWith: prefix },
      })),
    },
    select: { id: true, name: true },
  });

  return candidates.filter(
    (product) =>
      isTestProductName(product.name) && !isSeedProductName(product.name),
  );
}

async function collectPreview(
  tx: Prisma.TransactionClient,
  options: DemoResetOptions,
): Promise<PreviewSummary> {
  const counts = emptyTableCounts();
  for (const table of buildDemoResetDeleteOrder()) {
    counts[table] = await countRowsInTable(tx, table);
  }

  const testProducts = options.deleteTestProducts
    ? await findTestProducts(tx)
    : [];

  return {
    counts,
    testProductsToDelete: testProducts.length,
  };
}

function printPreview(preview: PreviewSummary, options: DemoResetOptions): void {
  console.log("Jumlah baris yang akan dihapus:");
  for (const table of buildDemoResetDeleteOrder()) {
    console.log(`- ${table}: ${preview.counts[table]}`);
  }
  if (options.deleteTestProducts) {
    console.log(
      `- produk uji (${TEST_PRODUCT_PREFIXES.join(", ")}): ${preview.testProductsToDelete}`,
    );
  }
  console.log(
    "Tabel users, store_settings, dan produk di luar kriteria tidak akan dihapus.",
  );
}

async function askForConfirmation(): Promise<string | null> {
  const rl = createInterface({ input, output });
  try {
    return await rl.question(
      "Ketik nama host database (tanpa port) untuk melanjutkan: ",
    );
  } catch {
    return null;
  } finally {
    rl.close();
  }
}

async function resetDemoData(
  prisma: PrismaClient,
  options: DemoResetOptions,
): Promise<ResetSummary> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '5s'");
      await tx.$executeRawUnsafe(RESET_LOCK_SQL);

      const seedRows = await tx.products.findMany({
        where: { name: { in: SEED_NAMES } },
        select: { id: true, name: true },
      });
      const seedByName = new Map(seedRows.map((row) => [row.name, row]));
      const missingSeedNames = SEED_NAMES.filter(
        (name) => !seedByName.has(name),
      );
      if (missingSeedNames.length > 0) {
        throw new SafeDemoResetError(
          `Produk seed tidak ditemukan: ${missingSeedNames.join(", ")}. ` +
            "Jalankan npm run seed lalu ulangi. Tidak ada data yang diubah.",
        );
      }
      const orderedSeedProducts = SEED_PRODUCTS.map((item) => {
        const row = seedByName.get(item.name);
        if (!row) {
          throw new SafeDemoResetError("Produk seed tidak lengkap.");
        }
        return row;
      });

      const testProducts = options.deleteTestProducts
        ? await findTestProducts(tx)
        : [];

      const deleted = emptyTableCounts();
      for (const table of buildDemoResetDeleteOrder()) {
        deleted[table] = await deleteAllRowsInTable(tx, table);
      }

      let testProductsDeleted = 0;
      if (options.deleteTestProducts && testProducts.length > 0) {
        const deletedProducts = await tx.products.deleteMany({
          where: { id: { in: testProducts.map((product) => product.id) } },
        });
        testProductsDeleted = deletedProducts.count;
      }

      const activated = await tx.products.updateMany({
        where: { id: { in: orderedSeedProducts.map((product) => product.id) } },
        data: { is_active: true },
      });

      for (const product of orderedSeedProducts) {
        await tx.stocks.upsert({
          where: { product_id: product.id },
          update: { qty_kg: INITIAL_STOCK },
          create: { product_id: product.id, qty_kg: INITIAL_STOCK },
        });
      }

      const admin = await tx.users.findUnique({
        where: { username: "admin" },
        select: { id: true },
      });
      const actorId = admin?.id ?? null;

      await tx.stock_movements.createMany({
        data: orderedSeedProducts.map((product) => ({
          product_id: product.id,
          type: "restock",
          delta_kg: INITIAL_STOCK,
          qty_after_kg: INITIAL_STOCK,
          ref_type: "initial_stock",
          reason: "Stok awal seed produk",
          actor_id: actorId,
        })),
      });

      const nonSeedProducts = await tx.products.findMany({
        where: { name: { notIn: SEED_NAMES } },
        select: {
          id: true,
          stocks: { select: { qty_kg: true } },
        },
        orderBy: { id: "asc" },
      });

      const nonSeedMovements: Prisma.stock_movementsCreateManyInput[] = [];
      let nonSeedSkippedZeroStock = 0;
      for (const product of nonSeedProducts) {
        if (!product.stocks) {
          nonSeedSkippedZeroStock += 1;
          continue;
        }
        const qty = new Decimal(product.stocks.qty_kg.toString());
        if (!qty.isFinite() || qty.lessThanOrEqualTo(0)) {
          nonSeedSkippedZeroStock += 1;
          continue;
        }
        const qtyFixed = qty.toFixed(2);
        nonSeedMovements.push({
          product_id: product.id,
          type: "restock",
          delta_kg: new Prisma.Decimal(qtyFixed),
          qty_after_kg: new Prisma.Decimal(qtyFixed),
          ref_type: "initial_stock",
          reason: "Stok awal produk setelah reset demo",
          actor_id: actorId,
        });
      }

      if (nonSeedMovements.length > 0) {
        await tx.stock_movements.createMany({ data: nonSeedMovements });
      }

      return {
        deleted,
        seedProductsActivated: activated.count,
        seedInitialMovements: orderedSeedProducts.length,
        nonSeedInitialMovements: nonSeedMovements.length,
        nonSeedSkippedZeroStock,
        testProductsDeleted,
      };
    },
    { maxWait: 10000, timeout: 60000 },
  );
}

async function createDemoExamples(
  prisma: PrismaClient,
): Promise<DemoSummary> {
  const { createPosTransaction, calculatePosTotals } = await import(
    "../src/lib/pos"
  );
  const { createOnlineOrder, getAvailablePaymentMethods } = await import(
    "../src/lib/orders"
  );
  const { applyAdminOrderAction } = await import("../src/lib/admin-orders");

  const [admin, cashier] = await Promise.all([
    prisma.users.findFirst({
      where: { role: "admin", is_active: true },
      orderBy: { created_at: "asc" },
      select: { id: true },
    }),
    prisma.users.findFirst({
      where: { role: "cashier", is_active: true },
      orderBy: { created_at: "asc" },
      select: { id: true },
    }),
  ]);

  if (!admin || !cashier) {
    throw new SafeDemoResetError(
      "Pengguna admin dan kasir aktif diperlukan untuk membuat contoh demo.",
    );
  }

  const productRows = await prisma.products.findMany({
    where: { name: { in: SEED_NAMES }, is_active: true },
    select: { id: true, name: true, price_per_kg: true },
  });
  const productByName = new Map(
    productRows.map((product) => [product.name, product]),
  );
  const productFor = (name: string) => {
    const product = productByName.get(name);
    if (!product) {
      throw new SafeDemoResetError(
        `Produk seed "${name}" tidak tersedia untuk contoh demo.`,
      );
    }
    return product;
  };

  const posSpecs = [
    {
      items: [
        { name: "Telur Ayam 1 kg", qtyKg: "1.00" },
        { name: "Telur Ayam 1/2 kg", qtyKg: "0.50" },
      ],
    },
    {
      items: [
        { name: "Telur Ayam 2 kg", qtyKg: "1.50" },
        { name: "Telur Ayam 1/4 kg", qtyKg: "2.25" },
      ],
    },
  ] as const;

  const posTransactions: DemoSummary["posTransactions"] = [];
  for (const spec of posSpecs) {
    const items = spec.items.map((item) => ({
      productId: productFor(item.name).id,
      qtyKg: item.qtyKg,
    }));
    const totals = calculatePosTotals(
      spec.items.map((item) => ({
        qtyKg: item.qtyKg,
        unitPrice: productFor(item.name).price_per_kg.toString(),
      })),
    );
    const paidAmount = new Decimal(totals.total).plus(20000).toFixed(0);

    const result = await createPosTransaction({
      items,
      paidAmount,
      cashierUserId: cashier.id,
    });
    if (result.kind !== "ok") {
      throw new SafeDemoResetError(
        `Contoh transaksi kasir gagal dibuat: ${result.message}`,
      );
    }
    posTransactions.push({
      trxNo: result.summary.trxNo,
      total: result.summary.total,
    });
  }

  const onlineSpecs = [
    {
      paymentMethod: "cod" as const,
      customerName: "Pelanggan Demo COD",
      customerPhone: "081234567810",
      shipAddress: "Jl. Contoh Demo No. 1, Purwodadi",
      customerNote: "Contoh pesanan demo",
      item: { name: "Telur Ayam 3 kg", qtyKg: "1.00" },
      actions: ["process", "ready", "complete"] as const,
    },
    {
      paymentMethod: "bank_transfer" as const,
      customerName: "Pelanggan Demo Transfer",
      customerPhone: "081234567811",
      shipAddress: "Jl. Contoh Demo No. 2, Purwodadi",
      customerNote: "Contoh pesanan demo transfer",
      item: { name: "Telur Ayam 4 kg", qtyKg: "0.50" },
      actions: ["mark_paid", "process", "ready", "complete"] as const,
    },
  ] as const;

  const onlineOrders: DemoSummary["onlineOrders"] = [];
  const availableMethods = await getAvailablePaymentMethods();
  for (const spec of onlineSpecs) {
    if (!availableMethods.includes(spec.paymentMethod)) {
      console.log(
        `- Contoh pesanan ${spec.paymentMethod} dilewati karena metode itu tidak tersedia di Pengaturan Toko.`,
      );
      continue;
    }
    const created = await createOnlineOrder({
      items: [
        {
          productId: productFor(spec.item.name).id,
          qtyKg: spec.item.qtyKg,
        },
      ],
      customerName: spec.customerName,
      customerPhone: spec.customerPhone,
      shipAddress: spec.shipAddress,
      customerNote: spec.customerNote,
      paymentMethod: spec.paymentMethod,
    });
    if (created.kind !== "ok") {
      throw new SafeDemoResetError(
        `Contoh pesanan online gagal dibuat: ${created.message}`,
      );
    }

    const orderId = BigInt(created.order.id);
    for (const action of spec.actions) {
      const actionResult = await applyAdminOrderAction({
        orderId,
        action,
        actorUserId: admin.id,
      });
      if (actionResult.kind !== "ok") {
        throw new SafeDemoResetError(
          `Contoh pesanan online gagal diselesaikan (${action}): ${actionResult.message}`,
        );
      }
    }

    onlineOrders.push({
      orderNo: created.order.orderNo,
      paymentMethod: spec.paymentMethod,
    });
  }

  return { posTransactions, onlineOrders };
}

function printResetSummary(
  summary: ResetSummary,
  options: DemoResetOptions,
): void {
  console.log("\nRingkasan hasil reset:");
  console.log("- Baris dihapus:");
  for (const table of buildDemoResetDeleteOrder()) {
    console.log(`  - ${table}: ${summary.deleted[table]}`);
  }
  console.log(
    `- Produk seed diaktifkan kembali: ${summary.seedProductsActivated}`,
  );
  console.log(
    `- Catatan stok awal seed dibuat: ${summary.seedInitialMovements}`,
  );
  console.log(
    `- Catatan stok awal produk non-seed dibuat: ${summary.nonSeedInitialMovements}`,
  );
  if (summary.nonSeedSkippedZeroStock > 0) {
    console.log(
      `- Produk non-seed dilewati karena stok 0 atau tidak punya baris stok: ${summary.nonSeedSkippedZeroStock} ` +
        "(delta_kg stok tidak boleh 0 menurut skema)",
    );
  }
  if (options.deleteTestProducts) {
    console.log(`- Produk uji dihapus: ${summary.testProductsDeleted}`);
  }
}

function printDemoSummary(summary: DemoSummary): void {
  console.log("- Contoh transaksi kasir hari ini:");
  for (const transaction of summary.posTransactions) {
    console.log(
      `  - ${transaction.trxNo} (total Rp ${transaction.total})`,
    );
  }
  console.log("- Contoh pesanan online Selesai hari ini:");
  for (const order of summary.onlineOrders) {
    console.log(`  - ${order.orderNo} (${order.paymentMethod})`);
  }
}

function printDatabaseWarning(): void {
  console.log(
    "\nPERINGATAN: Perintah ini menyentuh database yang dipakai aplikasi. " +
      "Jangan menjalankannya pada database produksi tanpa cadangan.",
  );
}

async function main(): Promise<number> {
  const parsedArgs = parseDemoResetArgs(process.argv.slice(2));
  if (!parsedArgs.ok) {
    console.error(parsedArgs.message);
    return 1;
  }
  if (parsedArgs.options.help) {
    printHelp();
    return 0;
  }

  let databaseClient: PrismaClient | null = null;
  let resetAttempted = false;
  let resetSucceeded = false;

  try {
    const { DATABASE_URL } = getServerEnv();
    const expectedHostname = parseDatabaseHostname(DATABASE_URL);

    const { prisma } = await import("../src/lib/db");
    databaseClient = prisma;

    const preview = await prisma.$transaction(
      (tx) => collectPreview(tx, parsedArgs.options),
      { maxWait: 10000, timeout: 15000 },
    );
    printPreview(preview, parsedArgs.options);

    const answer = await askForConfirmation();
    if (
      answer === null ||
      !isHostConfirmationValid(answer, expectedHostname)
    ) {
      console.log("Konfirmasi tidak cocok. Dibatalkan; tidak ada data yang diubah.");
      return 1;
    }

    resetAttempted = true;
    const resetSummary = await resetDemoData(prisma, parsedArgs.options);
    resetSucceeded = true;
    printResetSummary(resetSummary, parsedArgs.options);

    if (parsedArgs.options.withExamples) {
      try {
        const demoSummary = await createDemoExamples(prisma);
        printDemoSummary(demoSummary);
      } catch (error) {
        const detail =
          error instanceof SafeDemoResetError ? ` ${error.message}` : "";
        throw new SafeDemoResetError(
          `Reset selesai, tetapi contoh demo gagal dibuat.${detail} ` +
            "Data contoh yang sudah dibuat dapat tersimpan sebagian.",
        );
      }
    } else {
      console.log("- Contoh demo tidak dibuat (opsi --contoh tidak diberikan).");
    }

    printDatabaseWarning();
    return 0;
  } catch (error) {
    if (error instanceof SafeDemoResetError) {
      console.error(`\nGagal: ${error.message}`);
    } else {
      console.error(
        "\nGagal: terjadi kesalahan saat mengakses database. " +
          "Periksa konfigurasi koneksi lalu coba lagi.",
      );
    }
    if (resetAttempted) {
      if (!resetSucceeded) {
        console.error(
          "\nPERINGATAN: Proses reset menyentuh database yang dipakai aplikasi. " +
            "Transaksi yang gagal seharusnya dibatalkan, tetapi periksa kembali isi database.",
        );
      } else {
        printDatabaseWarning();
      }
    }
    return 1;
  } finally {
    if (databaseClient) {
      try {
        await databaseClient.$disconnect();
      } catch {
        // Tidak mencetak detail koneksi.
      }
    }
  }
}

main()
  .then((exitCode) => {
    process.exitCode = exitCode;
  })
  .catch(() => {
    console.error(
      "Perintah gagal: terjadi kesalahan yang tidak dapat ditampilkan secara aman.",
    );
    process.exitCode = 1;
  });
