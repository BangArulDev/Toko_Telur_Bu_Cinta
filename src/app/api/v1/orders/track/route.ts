import { NextResponse } from "next/server";
import { expireOverdueOrdersOnVisit } from "@/lib/order-expiry";
import {
  trackOnlineOrder,
  TRACKING_NOT_FOUND_MESSAGE,
} from "@/lib/order-tracking";
import {
  readTrackingRequest,
  trackingError,
} from "@/lib/order-tracking-request";

// POST agar nomor telepon tidak tercatat di alamat URL
export async function POST(request: Request) {
  const checked = await readTrackingRequest(request);
  if (!checked.ok) return checked.response;

  // Status yang dilihat pembeli harus sudah memperhitungkan batas waktunya
  await expireOverdueOrdersOnVisit({ force: true });
  const order = await trackOnlineOrder(checked.input);
  if (!order) {
    return trackingError(404, "NOT_FOUND", TRACKING_NOT_FOUND_MESSAGE);
  }
  return NextResponse.json(
    { order },
    { headers: { "Cache-Control": "no-store" } },
  );
}
