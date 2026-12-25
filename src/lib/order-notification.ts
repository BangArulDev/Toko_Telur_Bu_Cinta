import { prisma } from "./db";
import { getFonnteToken } from "./env";
import { formatKgValue, formatRupiah } from "./format";
import type { OnlineOrderReceiptDto } from "./online-cart";

const FONNTE_SEND_URL = "https://api.fonnte.com/send";
const SEND_TIMEOUT_MS = 8_000;

/** Kunci store_settings; sengaja terpisah dari profil toko yang tampil ke pembeli. */
export const ORDER_NOTIFICATION_KEY = "order_notification";

export type WhatsAppSendResult =
  | { ok: true }
  | { ok: false; reason: "not_configured" | "no_number" | "failed" };

export function parseOrderNotificationNumber(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const number = (value as Record<string, unknown>).whatsapp;
  return typeof number === "string" ? number.trim() : "";
}

function adminOrdersUrl(): string | null {
  // Diisi Vercel; tidak memakai header Host agar tautan tidak bisa dipalsukan
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return host ? `https://${host}/admin/pesanan` : null;
}

/**
 * Pesan lewat layanan pihak ketiga, jadi nama, telepon, dan alamat pembeli
 * tidak ikut dikirim. Admin melihatnya di halaman pesanan.
 */
export function buildNewOrderMessage(
  order: Pick<
    OnlineOrderReceiptDto,
    "orderNo" | "items" | "total" | "totalQtyKg" | "paymentMethod"
  >,
  ordersUrl: string | null = adminOrdersUrl(),
): string {
  return [
    "*Pesanan baru masuk*",
    `No: ${order.orderNo}`,
    "",
    ...order.items.map(
      (item) => `- ${item.productName}: ${formatKgValue(item.qtyKg)} kg`,
    ),
    "",
    `Total: ${formatRupiah(order.total)} (${formatKgValue(order.totalQtyKg)} kg)`,
    `Bayar: ${order.paymentMethod === "cod" ? "COD" : "Transfer Bank"}`,
    ...(ordersUrl ? ["", `Buka pesanan: ${ordersUrl}`] : []),
  ].join("\n");
}

/** Tidak pernah melempar galat: gagal kirim WA tidak boleh mengganggu pesanan. */
async function sendToAdmin(message: string): Promise<WhatsAppSendResult> {
  const token = getFonnteToken();
  if (!token) return { ok: false, reason: "not_configured" };

  try {
    const row = await prisma.store_settings.findUnique({
      where: { key: ORDER_NOTIFICATION_KEY },
      select: { value: true },
    });
    const target = parseOrderNotificationNumber(row?.value);
    if (!target) return { ok: false, reason: "no_number" };

    const response = await fetch(FONNTE_SEND_URL, {
      method: "POST",
      headers: { Authorization: token },
      body: new URLSearchParams({ target, message }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    // Fonnte membalas HTTP 200 dengan status false saat gagal
    const data = (await response.json()) as { status?: unknown; reason?: unknown };
    if (response.ok && data.status === true) return { ok: true };
    console.error(
      "Notifikasi WA ditolak:",
      response.status,
      typeof data.reason === "string" ? data.reason : "tanpa alasan",
    );
  } catch (error) {
    console.error(
      "Notifikasi WA gagal:",
      error instanceof Error ? error.name : "galat tidak dikenal",
    );
  }
  return { ok: false, reason: "failed" };
}

export function notifyAdminNewOrder(
  order: OnlineOrderReceiptDto,
): Promise<WhatsAppSendResult> {
  return sendToAdmin(buildNewOrderMessage(order));
}

export function sendTestNotification(): Promise<WhatsAppSendResult> {
  return sendToAdmin(
    "Pesan uji dari Toko Telur Bu Cinta. Notifikasi pesanan baru akan masuk ke nomor ini.",
  );
}
