import { NextResponse } from "next/server";
import { withApiAuth } from "@/lib/dal";
import { isJpeg, MAX_PHOTO_BYTES, saveProductPhoto } from "@/lib/product-photo";
import { parsePositiveBigIntId } from "@/lib/validation/stock";

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return withApiAuth(request, ["admin"], async () => {
    const productId = parsePositiveBigIntId((await context.params).id);
    if (!productId) {
      return errorResponse(400, "VALIDATION_ERROR", "ID produk tidak valid.");
    }

    const tooLarge = () =>
      errorResponse(413, "PHOTO_TOO_LARGE", "Ukuran foto terlalu besar.");
    if (Number(request.headers.get("content-length") ?? 0) > MAX_PHOTO_BYTES) {
      return tooLarge();
    }
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > MAX_PHOTO_BYTES) return tooLarge();
    if (!isJpeg(bytes)) {
      return errorResponse(400, "VALIDATION_ERROR", "Berkas harus berupa foto JPEG.");
    }

    const item = await saveProductPhoto(productId, bytes);
    return item
      ? NextResponse.json({ item })
      : errorResponse(404, "NOT_FOUND", "Produk tidak ditemukan.");
  });
}
