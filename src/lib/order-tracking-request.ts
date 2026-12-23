import { NextResponse } from "next/server";
import { enforceSameOrigin } from "./dal";
import {
  TRACKING_NOT_FOUND_MESSAGE,
  type TrackOrderInput,
  trackOrderSchema,
} from "./order-tracking";
import { getClientIp, isRateLimited } from "./rate-limit";

const MAX_ATTEMPTS_PER_MINUTE = 15;

export function trackingError(
  status: number,
  code: string,
  message: string,
): NextResponse {
  return NextResponse.json(
    { error: { code, message } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/** Pemeriksaan bersama untuk API lacak dan batalkan pesanan. */
export async function readTrackingRequest(
  request: Request,
): Promise<
  { ok: true; input: TrackOrderInput } | { ok: false; response: NextResponse }
> {
  const originError = enforceSameOrigin(request);
  if (originError) return { ok: false, response: originError };

  if (
    isRateLimited(`track:${getClientIp(request)}`, MAX_ATTEMPTS_PER_MINUTE, 60_000)
  ) {
    return {
      ok: false,
      response: trackingError(
        429,
        "TOO_MANY_REQUESTS",
        "Terlalu banyak percobaan. Silakan coba lagi satu menit lagi.",
      ),
    };
  }

  const parsed = trackOrderSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return {
      ok: false,
      response: trackingError(404, "NOT_FOUND", TRACKING_NOT_FOUND_MESSAGE),
    };
  }
  return { ok: true, input: parsed.data };
}
