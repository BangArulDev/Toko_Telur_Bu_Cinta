import { NextResponse } from "next/server";
import { withApiAuth } from "@/lib/dal";
import { listAdminStocks } from "@/lib/stocks";

export async function GET(request: Request) {
  return withApiAuth(request, ["admin"], async () => {
    const url = new URL(request.url);
    const q = url.searchParams.get("q") ?? "";
    const lowOnly = url.searchParams.get("lowOnly") === "true";

    const result = await listAdminStocks({ q, lowOnly });
    return NextResponse.json(
      {
        items: result.items,
        total: result.items.length,
        globalThresholdKg: result.globalThresholdKg,
      },
      { status: 200 },
    );
  });
}
