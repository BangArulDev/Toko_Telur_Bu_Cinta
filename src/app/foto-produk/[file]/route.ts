import { readProductPhoto } from "@/lib/product-photo";

export async function GET(
  _request: Request,
  context: { params: Promise<{ file: string }> },
) {
  const { file } = await context.params;
  const photo = await readProductPhoto(file);
  if (!photo) {
    return new Response("Foto tidak ditemukan.", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }
  // Alamat berubah setiap foto diganti, jadi aman disimpan lama
  return new Response(new Uint8Array(photo), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
