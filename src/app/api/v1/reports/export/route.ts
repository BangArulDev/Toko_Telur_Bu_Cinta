import { NextResponse } from "next/server";
import { withApiAuth } from "@/lib/dal";
import { getSalesReport } from "@/lib/reports";
import { buildSalesReportExcelBuffer } from "@/lib/reports-excel";
import {
  getJakartaDateTimeParts,
  parseReportSearchParams,
} from "@/lib/validation/report";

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
      page: 1,
      includeAllTransactions: true,
    });

    const buffer = await buildSalesReportExcelBuffer(report);
    const jakartaToday = getJakartaDateTimeParts(new Date()).ymd;
    const filename = `laporan-penjualan-${jakartaToday}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  });
}
