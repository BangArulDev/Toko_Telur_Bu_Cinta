import { NextResponse } from "next/server";
import { listPublicCatalogForCart } from "@/lib/orders";

export async function GET() {
  const products = await listPublicCatalogForCart();
  return NextResponse.json(
    { products },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
