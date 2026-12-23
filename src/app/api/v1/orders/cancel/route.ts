import { NextResponse } from "next/server";
import { cancelOrderByCustomer, trackOnlineOrder } from "@/lib/order-tracking";
import {
  readTrackingRequest,
  trackingError,
} from "@/lib/order-tracking-request";

export async function POST(request: Request) {
  const checked = await readTrackingRequest(request);
  if (!checked.ok) return checked.response;

  const result = await cancelOrderByCustomer(checked.input);
  if (result.kind === "not_found") {
    return trackingError(404, "NOT_FOUND", result.message);
  }
  if (result.kind === "not_allowed") {
    return trackingError(409, "INVALID_TRANSITION", result.message);
  }
  return NextResponse.json(
    { order: await trackOnlineOrder(checked.input) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
