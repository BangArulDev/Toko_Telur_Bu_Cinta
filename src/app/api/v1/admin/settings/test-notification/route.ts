import { NextResponse } from "next/server";
import { withApiAuth } from "@/lib/dal";
import { sendTestNotification } from "@/lib/order-notification";
import { isRateLimited } from "@/lib/rate-limit";

const FAILURES = {
  not_configured: {
    status: 503,
    message: "Layanan pengirim WhatsApp belum dipasang. Hubungi programmer.",
  },
  no_number: {
    status: 409,
    message: "Isi dan simpan dulu nomor WhatsApp admin.",
  },
  failed: {
    status: 502,
    message:
      "Pesan uji gagal dikirim. Periksa sambungan WhatsApp pengirim dan sisa kuotanya di Fonnte.",
  },
} as const;

export async function POST(request: Request) {
  return withApiAuth(request, ["admin"], async (user) => {
    if (isRateLimited(`test-notification:${user.id}`, 3, 60_000)) {
      return NextResponse.json(
        {
          error: {
            code: "TOO_MANY_REQUESTS",
            message: "Terlalu sering mengirim pesan uji. Coba lagi 1 menit lagi.",
          },
        },
        { status: 429 },
      );
    }

    const result = await sendTestNotification();
    if (result.ok) return NextResponse.json({ ok: true });

    const failure = FAILURES[result.reason];
    return NextResponse.json(
      { error: { code: "NOTIFICATION_FAILED", message: failure.message } },
      { status: failure.status },
    );
  });
}
