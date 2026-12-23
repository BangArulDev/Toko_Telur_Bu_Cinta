import { NextResponse } from "next/server";
import {
  countNewOnlineOrders,
  countRefundDueOrders,
  listAdminOrderPage,
} from "@/lib/admin-orders";
import { withApiAuth } from "@/lib/dal";
import { expireOverdueOrdersOnVisit } from "@/lib/order-expiry";
import {
  ADMIN_ORDER_STATUS_FILTERS,
  parseOrderLimit,
  type AdminOrderStatusFilter,
} from "@/lib/validation/admin-order";

function parseStatusFilter(raw: string | null): AdminOrderStatusFilter {
  if (
    raw &&
    (ADMIN_ORDER_STATUS_FILTERS as readonly string[]).includes(raw)
  ) {
    return raw as AdminOrderStatusFilter;
  }
  return "all";
}

export async function GET(request: Request) {
  return withApiAuth(request, ["admin"], async () => {
    const { searchParams } = new URL(request.url);
    const status = parseStatusFilter(searchParams.get("status"));

    const q = (searchParams.get("q") ?? "").trim().slice(0, 100);

    await expireOverdueOrdersOnVisit();
    const [{ orders, hasMore }, newCount, refundDueCount] = await Promise.all([
      listAdminOrderPage({
        status,
        q,
        limit: parseOrderLimit(searchParams.get("limit")),
      }),
      countNewOnlineOrders(),
      countRefundDueOrders(),
    ]);

    return NextResponse.json({ orders, hasMore, newCount, refundDueCount });
  });
}
