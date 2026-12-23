import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../src/generated/prisma/client";
import { getSeedEnv, getServerEnv } from "../src/lib/env";
import { INITIAL_STOCK_KG, SEED_PRODUCTS } from "../src/lib/seed-data";

dotenv.config({ path: ".env.local" });
dotenv.config();

const BCRYPT_COST = 12;

const PRICE_PER_KG = new Prisma.Decimal("30000");
const COST_PER_KG = new Prisma.Decimal("24000");
const INITIAL_STOCK_KG_DECIMAL = new Prisma.Decimal(INITIAL_STOCK_KG);
const PLACEHOLDER_PHOTO_URL = "/products/telur-placeholder.svg";

async function main() {
  const { DATABASE_URL } = getServerEnv();
  const { SEED_ADMIN_PASSWORD, SEED_CASHIER_PASSWORD } = getSeedEnv();

  const adapter = new PrismaPg({ connectionString: DATABASE_URL });
  const prisma = new PrismaClient({ adapter });

  try {
    const adminPasswordHash = await bcrypt.hash(SEED_ADMIN_PASSWORD, BCRYPT_COST);
    const cashierPasswordHash = await bcrypt.hash(SEED_CASHIER_PASSWORD, BCRYPT_COST);

    const adminUser = await prisma.users.upsert({
      where: { username: "admin" },
      update: {
        name: "Bu Cinta",
        password_hash: adminPasswordHash,
        role: "admin",
        is_active: true,
      },
      create: {
        name: "Bu Cinta",
        username: "admin",
        password_hash: adminPasswordHash,
        role: "admin",
        is_active: true,
      },
      select: { id: true, username: true, role: true },
    });

    const cashierUser = await prisma.users.upsert({
      where: { username: "kasir" },
      update: {
        name: "Kasir Toko",
        password_hash: cashierPasswordHash,
        role: "cashier",
        is_active: true,
      },
      create: {
        name: "Kasir Toko",
        username: "kasir",
        password_hash: cashierPasswordHash,
        role: "cashier",
        is_active: true,
      },
      select: { id: true, username: true, role: true },
    });

    let createdStockCount = 0;

    for (const item of SEED_PRODUCTS) {
      const product = await prisma.products.upsert({
        where: { name: item.name },
        update: {
          category: item.category,
          description: item.description,
          price_per_kg: PRICE_PER_KG,
          cost_per_kg: COST_PER_KG,
          photo_url: PLACEHOLDER_PHOTO_URL,
          is_active: true,
        },
        create: {
          name: item.name,
          category: item.category,
          description: item.description,
          price_per_kg: PRICE_PER_KG,
          cost_per_kg: COST_PER_KG,
          photo_url: PLACEHOLDER_PHOTO_URL,
          is_active: true,
        },
        select: { id: true, name: true },
      });

      const existingStock = await prisma.stocks.findUnique({
        where: { product_id: product.id },
        select: { product_id: true },
      });

      if (!existingStock) {
        await prisma.$transaction(async (tx) => {
          await tx.stocks.create({
            data: {
              product_id: product.id,
              qty_kg: INITIAL_STOCK_KG_DECIMAL,
            },
          });
          await tx.stock_movements.create({
            data: {
              product_id: product.id,
              type: "restock",
              delta_kg: INITIAL_STOCK_KG_DECIMAL,
              qty_after_kg: INITIAL_STOCK_KG_DECIMAL,
              ref_type: "initial_stock",
              actor_id: adminUser.id,
              reason: "Stok awal seed produk",
            },
          });
        });
        createdStockCount += 1;
      }
    }

    console.log(
      `Seed selesai: pengguna (${adminUser.username}, ${cashierUser.username}), ` +
        `${SEED_PRODUCTS.length} produk siap, ${createdStockCount} stok awal dibuat.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("Seed gagal:", error instanceof Error ? error.message : "Kesalahan tidak diketahui");
  process.exit(1);
});
