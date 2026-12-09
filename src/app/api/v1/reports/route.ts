import { NextResponse } from "next/server";
import { withApiAuth } from "@/lib/dal";
import { getSalesReport } from "@/lib/reports";
import { parseReportSearchParams } from "@/lib/validation/report";

export async function GET(request: Request) {
  return withApiAuth(request, ["admin"], async () => {
    const { searchParams } = new URL(request.url);
    const parsed = parseReportSearchParams(searchParams);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: parsed.message } },
        { status: 400 },
      );
    }

    const report = await getSalesReport({
      range: parsed.data.range,
      source: parsed.data.source,
      page: parsed.data.page,
      includeCharts: parsed.data.includeCharts,
    });

    return NextResponse.json({ report }, { status: 200 });
  });
}
