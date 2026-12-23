import { NextResponse } from "next/server";
import { withApiAuth } from "@/lib/dal";
import { expireOverdueOrdersOnVisit } from "@/lib/order-expiry";
import { listPosActiveProducts } from "@/lib/pos";

export async function GET(request: Request) {
  return withApiAuth(request, ["cashier", "admin"], async () => {
    const url = new URL(request.url);
    const q = url.searchParams.get("q") ?? "";
    await expireOverdueOrdersOnVisit();
    const items = await listPosActiveProducts({ q });
    return NextResponse.json({ items, total: items.length }, { status: 200 });
  });
}
