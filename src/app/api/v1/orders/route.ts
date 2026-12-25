import { after, NextResponse } from "next/server";
import { enforceSameOrigin } from "@/lib/dal";
import { getFonnteToken } from "@/lib/env";
import { notifyAdminNewOrder } from "@/lib/order-notification";
import { createOnlineOrder } from "@/lib/orders";
import { type OnlineOrderReceiptDto } from "@/lib/online-cart";
import { createOrderSchema } from "@/lib/validation/order";
import { formatZodFieldErrors } from "@/lib/validation/stock";

export const MAX_ORDER_BODY_BYTES = 16 * 1024; // 16 KB

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

async function readLimitedRequestText(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false }> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return { ok: false };
    }
  }

  if (!request.body) {
    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      return { ok: false };
    }
    return { ok: true, text };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return { ok: false };
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { ok: true, text: new TextDecoder("utf-8").decode(merged) };
}

const JAKARTA_YMD_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function formatJakartaYmdCompact(now: Date): string {
  const parts = JAKARTA_YMD_FORMATTER.formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}${month}${day}`;
}

function buildHoneypotFakeReceipt(): OnlineOrderReceiptDto {
  const now = new Date();
  const payBefore = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const ymd = formatJakartaYmdCompact(now);
  return {
    id: "0",
    orderNo: `TLR-${ymd}-0000`,
    status: "pending_payment",
    paymentMethod: "cod",
    customerName: "Pelanggan",
    customerPhone: "628000000000",
    shipAddress: "Purwodadi",
    customerNote: null,
    subtotal: "0",
    shippingFee: "0",
    total: "0",
    totalQtyKg: "0.00",
    payBefore: payBefore.toISOString(),
    createdAt: now.toISOString(),
    items: [],
    bankAccount: {
      bank: "",
      accountNo: "",
      accountName: "",
    },
  };
}

export async function POST(request: Request) {
  const originError = enforceSameOrigin(request);
  if (originError) return originError;

  const limitedBody = await readLimitedRequestText(request, MAX_ORDER_BODY_BYTES);
  if (!limitedBody.ok) {
    return NextResponse.json(
      {
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: "Ukuran data pesanan terlalu besar.",
        },
      },
      { status: 413, headers: NO_STORE_HEADERS },
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(limitedBody.text);
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Format data pesanan tidak valid.",
        },
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  // Kolom honeypot tersembunyi: jika terisi, balas seolah berhasil tanpa menyimpan apa pun
  if (
    body &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    typeof (body as Record<string, unknown>).website === "string" &&
    ((body as Record<string, unknown>).website as string).trim().length > 0
  ) {
    return NextResponse.json(
      { order: buildHoneypotFakeReceipt() },
      { status: 201, headers: NO_STORE_HEADERS },
    );
  }

  const parsed = createOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Data pesanan belum lengkap atau tidak valid.",
          fieldErrors: formatZodFieldErrors(parsed.error.issues),
        },
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  if (parsed.data.website.length > 0) {
    return NextResponse.json(
      { order: buildHoneypotFakeReceipt() },
      { status: 201, headers: NO_STORE_HEADERS },
    );
  }

  const result = await createOnlineOrder({
    items: parsed.data.items.map((item) => ({
      productId: BigInt(item.productId),
      qtyKg: item.qtyKg,
      seenPricePerKg: item.seenPricePerKg,
    })),
    customerName: parsed.data.customerName,
    customerPhone: parsed.data.customerPhone,
    shipAddress: parsed.data.shipAddress,
    customerNote: parsed.data.customerNote,
    paymentMethod: parsed.data.paymentMethod,
  });

  if (result.kind === "empty_items" || result.kind === "invalid_phone") {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: result.message } },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  if (result.kind === "too_many_pending") {
    return NextResponse.json(
      { error: { code: "TOO_MANY_PENDING_ORDERS", message: result.message } },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  if (result.kind === "too_many_recent") {
    return NextResponse.json(
      { error: { code: "TOO_MANY_REQUESTS", message: result.message } },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  if (result.kind === "payment_unavailable") {
    return NextResponse.json(
      {
        error: {
          code: "PAYMENT_METHOD_UNAVAILABLE",
          message: result.message,
          fieldErrors: { paymentMethod: result.message },
        },
      },
      { status: 409, headers: NO_STORE_HEADERS },
    );
  }

  if (result.kind === "not_found") {
    return NextResponse.json(
      { error: { code: "NOT_FOUND", message: result.message } },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  if (result.kind === "inactive_product") {
    return NextResponse.json(
      { error: { code: "PRODUCT_INACTIVE", message: result.message } },
      { status: 409, headers: NO_STORE_HEADERS },
    );
  }

  if (result.kind === "price_changed") {
    return NextResponse.json(
      { error: { code: "PRICE_CHANGED", message: result.message } },
      { status: 409, headers: NO_STORE_HEADERS },
    );
  }

  if (result.kind === "insufficient_stock") {
    return NextResponse.json(
      { error: { code: "INSUFFICIENT_STOCK", message: result.message } },
      { status: 409, headers: NO_STORE_HEADERS },
    );
  }

  // Dikirim setelah jawaban, jadi pembeli tidak menunggu WhatsApp
  if (result.isNew && getFonnteToken()) {
    after(() => notifyAdminNewOrder(result.order));
  }

  return NextResponse.json(
    { order: result.order },
    { status: 201, headers: NO_STORE_HEADERS },
  );
}
