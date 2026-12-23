import { NextResponse } from "next/server";
import { countNewOnlineOrders, getLatestOnlineOrderId } from "@/lib/admin-orders";
import { withApiAuth } from "@/lib/dal";
import { expireOverdueOrdersOnVisit } from "@/lib/order-expiry";

export async function GET(request: Request) {
  // Dipanggil berkala oleh menu, jadi tidak boleh memperpanjang sesi yang ditinggal
  return withApiAuth(
    request,
    ["admin"],
    async () => {
      await expireOverdueOrdersOnVisit();
      const [newCount, latestOrderId] = await Promise.all([
        countNewOnlineOrders(),
        getLatestOnlineOrderId(),
      ]);
      return NextResponse.json({ newCount, latestOrderId });
    },
    { refreshSession: false },
  );
}
