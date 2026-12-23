import { createHash } from "node:crypto";
import { prisma } from "./db";
import { ADMIN_PRODUCT_INCLUDE, toAdminProductDto, type AdminProductDto } from "./products";

export const MAX_PHOTO_BYTES = 400 * 1024;
const MAIN_PHOTO_POSITION = 1;
const DATA_URL_PREFIX = "data:image/jpeg;base64,";

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function photoVersion(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 12);
}

/**
 * Isi foto disimpan di product_photos, sedangkan products.photo_url hanya
 * memuat alamatnya, supaya daftar produk tetap ringan.
 */
export async function saveProductPhoto(
  productId: bigint,
  bytes: Uint8Array,
): Promise<AdminProductDto | null> {
  const url = DATA_URL_PREFIX + Buffer.from(bytes).toString("base64");
  const publicPath = `/foto-produk/${productId}-${photoVersion(bytes)}.jpg`;

  return prisma.$transaction(async (tx) => {
    const product = await tx.products.findUnique({
      where: { id: productId },
      select: { id: true },
    });
    if (!product) return null;

    await tx.product_photos.upsert({
      where: {
        product_id_position: { product_id: productId, position: MAIN_PHOTO_POSITION },
      },
      update: { url },
      create: { product_id: productId, position: MAIN_PHOTO_POSITION, url },
    });
    const updated = await tx.products.update({
      where: { id: productId },
      data: { photo_url: publicPath },
      include: ADMIN_PRODUCT_INCLUDE,
    });
    return toAdminProductDto(updated);
  });
}

export async function readProductPhoto(fileName: string): Promise<Buffer | null> {
  const match = /^(\d{1,18})-([0-9a-f]{12})\.jpg$/.exec(fileName);
  if (!match) return null;

  const photo = await prisma.product_photos.findUnique({
    where: {
      product_id_position: {
        product_id: BigInt(match[1]),
        position: MAIN_PHOTO_POSITION,
      },
    },
    select: { url: true },
  });
  if (!photo?.url.startsWith(DATA_URL_PREFIX)) return null;

  const bytes = Buffer.from(photo.url.slice(DATA_URL_PREFIX.length), "base64");
  return photoVersion(bytes) === match[2] ? bytes : null;
}
