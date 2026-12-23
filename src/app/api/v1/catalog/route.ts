import { NextResponse } from "next/server";
import { expireOverdueOrdersOnVisit } from "@/lib/order-expiry";
import {
  getAvailablePaymentMethods,
  listPublicActiveProducts,
} from "@/lib/orders";

export async function GET() {
  await expireOverdueOrdersOnVisit();
  const [products, paymentMethods] = await Promise.all([
    listPublicActiveProducts(),
    getAvailablePaymentMethods(),
  ]);
  return NextResponse.json(
    { products, paymentMethods },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
