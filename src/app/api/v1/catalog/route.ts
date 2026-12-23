import { NextResponse } from "next/server";
import {
  getAvailablePaymentMethods,
  listPublicCatalogForCart,
} from "@/lib/orders";

export async function GET() {
  const [products, paymentMethods] = await Promise.all([
    listPublicCatalogForCart(),
    getAvailablePaymentMethods(),
  ]);
  return NextResponse.json(
    { products, paymentMethods },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
