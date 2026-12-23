import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";
import {
  addDaysToYmd,
  formatUtcYmd,
  getJakartaDateTimeParts,
  getMondayYmd,
  REPORT_PAGE_SIZE,
  type ReportPeriodPreset,
  type ReportSourceFilter,
  resolveChartRanges,
  type ResolvedReportRange,
  resolveJakartaReportRange,
} from "./validation/report";

const ZERO_KG = new Decimal("0.00");
const ZERO_RUPIAH = new Decimal("0");
const ZERO_EXACT = new Decimal("0.00");

export type ReportSourceBreakdownDto = {
  transactionCount: number;
  totalQtyKg: string;
  revenue: string;
  cost: string;
  grossProfit: string;
};

export type ReportProductSummaryDto = {
  productId: string;
  productName: string;
  qtyKg: string;
  revenue: string;
  cost: string;
  grossProfit: string;
};

export type ReportTransactionRowDto = {
  id: string;
  trxNo: string;
  soldAt: string;
  jakartaDateYmd: string;
  jakartaTimeWib: string;
  source: "pos" | "online";
  qtyKg: string;
  revenue: string;
  cost: string;
  grossProfit: string;
  items: ReportTransactionItemDto[];
};

export type ReportTransactionItemDto = {
  productName: string;
  qtyKg: string;
  revenue: string;
  cost: string;
  grossProfit: string;
};

export type SalesReportSummaryDto = {
  revenue: string;
  cost: string;
  grossProfit: string;
  transactionCount: number;
  totalQtyKg: string;
  productsRevenueSum: string;
  roundingDiff: string;
  productsCostSum: string;
  costRoundingDiff: string;
  productsGrossProfitSum: string;
  grossProfitRoundingDiff: string;
  bySource: {
    pos: ReportSourceBreakdownDto;
    online: ReportSourceBreakdownDto;
  };
};

export type SalesChartBucketDto = {
  key: string;
  label: string;
  transactionCount: number;
  totalQtyKg: string;
  revenue: string;
  cost: string;
  grossProfit: string;
};

export type SalesReportChartsDto = {
  daily: {
    fromYmd: string;
    toYmd: string;
    followsSelectedPeriod: boolean;
    items: SalesChartBucketDto[];
  };
  monthly: {
    fromYm: string;
    toYm: string;
    items: SalesChartBucketDto[];
  };
  weekly: {
    fromYmd: string;
    toYmd: string;
    items: SalesChartBucketDto[];
  };
  yearly: {
    fromYear: number;
    toYear: number;
    items: SalesChartBucketDto[];
  };
};

export type SalesReportDto = {
  period: {
    preset: ReportPeriodPreset;
    fromYmd: string;
    toYmd: string;
  };
  source: ReportSourceFilter;
  summary: SalesReportSummaryDto;
  products: ReportProductSummaryDto[];
  transactions: {
    items: ReportTransactionRowDto[];
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  charts?: SalesReportChartsDto;
};

export type ReportTransactionRecord = {
  id: bigint;
  trx_no: string;
  source: string;
  sold_at: Date | null;
  subtotal: Prisma.Decimal;
  transaction_items: Array<{
    product_id: bigint;
    product_name: string;
    qty_kg: Prisma.Decimal;
    unit_cost: Prisma.Decimal;
    line_total: Prisma.Decimal;
  }>;
};

export function computeTransactionReportValues(trx: ReportTransactionRecord): {
  revenueDec: Decimal;
  costDec: Decimal;
  grossProfitDec: Decimal;
  qtyKgDec: Decimal;
} {
  // Pendapatan per transaksi = transactions.subtotal (barang saja, ongkir tidak termasuk)
  const revenueDec = new Decimal(trx.subtotal.toString()).toDecimalPlaces(
    0,
    Decimal.ROUND_HALF_UP,
  );

  // Modal per transaksi = jumlah eksak (qty_kg * unit_cost) semua baris, dibulatkan SATU KALI per transaksi
  let rawCostDec = ZERO_EXACT;
  let qtyKgDec = ZERO_KG;
  for (const item of trx.transaction_items) {
    const itemQty = new Decimal(item.qty_kg.toString());
    const itemUnitCost = new Decimal(item.unit_cost.toString());
    rawCostDec = rawCostDec.plus(itemQty.times(itemUnitCost));
    qtyKgDec = qtyKgDec.plus(itemQty);
  }

  const costDec = rawCostDec.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const grossProfitDec = revenueDec.minus(costDec);

  return {
    revenueDec,
    costDec,
    grossProfitDec,
    qtyKgDec,
  };
}

export function buildSalesReportFromRows(params: {
  rows: ReportTransactionRecord[];
  range: ResolvedReportRange;
  source: ReportSourceFilter;
  page: number;
  includeAllTransactions?: boolean;
}): SalesReportDto {
  let totalRevenueDec = ZERO_RUPIAH;
  let totalCostDec = ZERO_RUPIAH;
  let totalGrossProfitDec = ZERO_RUPIAH;
  let totalQtyDec = ZERO_KG;
  let productsRevenueSumDec = ZERO_EXACT;
  let productsCostSumDec = ZERO_EXACT;
  let productsGrossProfitSumDec = ZERO_EXACT;

  const sourceAcc = {
    pos: {
      count: 0,
      qtyKg: ZERO_KG,
      revenue: ZERO_RUPIAH,
      cost: ZERO_RUPIAH,
      grossProfit: ZERO_RUPIAH,
    },
    online: {
      count: 0,
      qtyKg: ZERO_KG,
      revenue: ZERO_RUPIAH,
      cost: ZERO_RUPIAH,
      grossProfit: ZERO_RUPIAH,
    },
  };

  const productAcc = new Map<
    string,
    {
      productId: string;
      productName: string;
      qtyKg: Decimal;
      revenue: Decimal;
      rawCost: Decimal;
    }
  >();

  const allTransactionDtos: ReportTransactionRowDto[] = [];

  for (const trx of params.rows) {
    if (!trx.sold_at) continue;
    const channel: "pos" | "online" = trx.source === "online" ? "online" : "pos";
    const calc = computeTransactionReportValues(trx);

    totalRevenueDec = totalRevenueDec.plus(calc.revenueDec);
    totalCostDec = totalCostDec.plus(calc.costDec);
    totalGrossProfitDec = totalGrossProfitDec.plus(calc.grossProfitDec);
    totalQtyDec = totalQtyDec.plus(calc.qtyKgDec);

    const bucket = sourceAcc[channel];
    bucket.count += 1;
    bucket.qtyKg = bucket.qtyKg.plus(calc.qtyKgDec);
    bucket.revenue = bucket.revenue.plus(calc.revenueDec);
    bucket.cost = bucket.cost.plus(calc.costDec);
    bucket.grossProfit = bucket.grossProfit.plus(calc.grossProfitDec);

    for (const item of trx.transaction_items) {
      const pid = item.product_id.toString();
      const itemQty = new Decimal(item.qty_kg.toString());
      const itemLineTotal = new Decimal(item.line_total.toString());
      const itemRawCost = itemQty.times(item.unit_cost.toString());

      productsRevenueSumDec = productsRevenueSumDec.plus(itemLineTotal);
      productsCostSumDec = productsCostSumDec.plus(itemRawCost);
      productsGrossProfitSumDec = productsGrossProfitSumDec.plus(
        itemLineTotal.minus(itemRawCost),
      );

      const existing = productAcc.get(pid);
      if (existing) {
        existing.productName = item.product_name;
        existing.qtyKg = existing.qtyKg.plus(itemQty);
        existing.revenue = existing.revenue.plus(itemLineTotal);
        existing.rawCost = existing.rawCost.plus(itemRawCost);
      } else {
        productAcc.set(pid, {
          productId: pid,
          productName: item.product_name,
          qtyKg: itemQty,
          revenue: itemLineTotal,
          rawCost: itemRawCost,
        });
      }
    }

    const jakartaParts = getJakartaDateTimeParts(trx.sold_at);
    allTransactionDtos.push({
      items: trx.transaction_items.map((item) => {
        const itemRevenue = new Decimal(item.line_total.toString());
        const itemCost = new Decimal(item.qty_kg.toString()).times(
          item.unit_cost.toString(),
        );
        return {
          productName: item.product_name,
          qtyKg: new Decimal(item.qty_kg.toString()).toFixed(2),
          revenue: itemRevenue.toFixed(2),
          cost: itemCost.toFixed(2),
          grossProfit: itemRevenue.minus(itemCost).toFixed(2),
        };
      }),
      id: trx.id.toString(),
      trxNo: trx.trx_no,
      soldAt: trx.sold_at.toISOString(),
      jakartaDateYmd: jakartaParts.ymd,
      jakartaTimeWib: jakartaParts.hhmmWib,
      source: channel,
      qtyKg: calc.qtyKgDec.toFixed(2),
      revenue: calc.revenueDec.toFixed(0),
      cost: calc.costDec.toFixed(0),
      grossProfit: calc.grossProfitDec.toFixed(0),
    });
  }

  const roundingDiffDec = totalRevenueDec.minus(productsRevenueSumDec);
  const costRoundingDiffDec = totalCostDec.minus(productsCostSumDec);
  const grossProfitRoundingDiffDec = totalGrossProfitDec.minus(
    productsGrossProfitSumDec,
  );

  const products: ReportProductSummaryDto[] = Array.from(productAcc.values())
    .sort((a, b) => {
      const diff = b.revenue.comparedTo(a.revenue);
      if (diff !== 0) return diff;
      return a.productName.localeCompare(b.productName, "id");
    })
    .map((p) => {
      const gross = p.revenue.minus(p.rawCost);
      return {
        productId: p.productId,
        productName: p.productName,
        qtyKg: p.qtyKg.toFixed(2),
        revenue: p.revenue.toFixed(2),
        cost: p.rawCost.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
        grossProfit: gross.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
      };
    });

  const totalItems = allTransactionDtos.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / REPORT_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, params.page), totalPages);
  const startIndex = (safePage - 1) * REPORT_PAGE_SIZE;
  const pagedTransactions = params.includeAllTransactions
    ? allTransactionDtos
    : allTransactionDtos.slice(startIndex, startIndex + REPORT_PAGE_SIZE);

  return {
    period: {
      preset: params.range.preset,
      fromYmd: params.range.fromYmd,
      toYmd: params.range.toYmd,
    },
    source: params.source,
    summary: {
      revenue: totalRevenueDec.toFixed(0),
      cost: totalCostDec.toFixed(0),
      grossProfit: totalGrossProfitDec.toFixed(0),
      transactionCount: totalItems,
      totalQtyKg: totalQtyDec.toFixed(2),
      productsRevenueSum: productsRevenueSumDec.toFixed(2),
      roundingDiff: roundingDiffDec.toFixed(2),
      productsCostSum: productsCostSumDec.toFixed(2),
      costRoundingDiff: costRoundingDiffDec.toFixed(2),
      productsGrossProfitSum: productsGrossProfitSumDec.toFixed(2),
      grossProfitRoundingDiff: grossProfitRoundingDiffDec.toFixed(2),
      bySource: {
        pos: {
          transactionCount: sourceAcc.pos.count,
          totalQtyKg: sourceAcc.pos.qtyKg.toFixed(2),
          revenue: sourceAcc.pos.revenue.toFixed(0),
          cost: sourceAcc.pos.cost.toFixed(0),
          grossProfit: sourceAcc.pos.grossProfit.toFixed(0),
        },
        online: {
          transactionCount: sourceAcc.online.count,
          totalQtyKg: sourceAcc.online.qtyKg.toFixed(2),
          revenue: sourceAcc.online.revenue.toFixed(0),
          cost: sourceAcc.online.cost.toFixed(0),
          grossProfit: sourceAcc.online.grossProfit.toFixed(0),
        },
      },
    },
    products,
    transactions: {
      items: pagedTransactions,
      page: safePage,
      pageSize: REPORT_PAGE_SIZE,
      totalItems,
      totalPages,
    },
  };
}

const SHORT_ID_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Ags",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

function formatDayChartLabel(ymd: string): string {
  const [, m, d] = ymd.split("-").map(Number);
  return `${String(d).padStart(2, "0")} ${SHORT_ID_MONTHS[(m ?? 1) - 1] ?? ""}`;
}

function formatMonthChartLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${SHORT_ID_MONTHS[(m ?? 1) - 1] ?? ""} ${String(y).slice(-2)}`;
}

/** Total penjualan satu hari WIB; bahan semua grafik. */
export type SalesDayTotal = {
  ymd: string;
  transactionCount: number;
  qtyKg: string;
  revenue: string;
  cost: string;
};

/**
 * Dijumlahkan di database supaya grafik lima tahun tidak perlu memuat setiap
 * transaksi. Modal dibulatkan satu kali per transaksi, sama dengan laporan.
 */
async function loadSalesDayTotals(
  params: { start: Date; endExclusive: Date; source: ReportSourceFilter },
  db: typeof prisma,
): Promise<SalesDayTotal[]> {
  const sources = params.source === "all" ? ["pos", "online"] : [params.source];
  return db.$queryRaw<SalesDayTotal[]>`
    SELECT to_char(t.sold_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS "ymd",
           count(*)::int AS "transactionCount",
           sum(i.qty_kg)::text AS "qtyKg",
           sum(t.subtotal)::text AS "revenue",
           sum(round(i.cost))::text AS "cost"
    FROM transactions t
    CROSS JOIN LATERAL (
      SELECT COALESCE(sum(qty_kg), 0) AS qty_kg,
             COALESCE(sum(qty_kg * unit_cost), 0) AS cost
      FROM transaction_items
      WHERE transaction_id = t.id
    ) i
    WHERE t.status = 'completed'
      AND t.sold_at >= CAST(${params.start.toISOString()} AS TIMESTAMPTZ)
      AND t.sold_at < CAST(${params.endExclusive.toISOString()} AS TIMESTAMPTZ)
      AND t.source IN (${Prisma.join(sources)})
    GROUP BY 1
  `;
}

function buildChartBuckets(
  days: SalesDayTotal[],
  slots: Array<{ key: string; label: string }>,
  keyOfDay: (ymd: string) => string,
): SalesChartBucketDto[] {
  const totals = new Map(
    slots.map((slot) => [
      slot.key,
      { count: 0, qtyKg: ZERO_KG, revenue: ZERO_RUPIAH, cost: ZERO_RUPIAH },
    ]),
  );
  for (const day of days) {
    const total = totals.get(keyOfDay(day.ymd));
    if (!total) continue;
    total.count += day.transactionCount;
    total.qtyKg = total.qtyKg.plus(day.qtyKg);
    total.revenue = total.revenue.plus(day.revenue);
    total.cost = total.cost.plus(day.cost);
  }
  return slots.map(({ key, label }) => {
    const total = totals.get(key)!;
    return {
      key,
      label,
      transactionCount: total.count,
      totalQtyKg: total.qtyKg.toFixed(2),
      revenue: total.revenue.toFixed(0),
      cost: total.cost.toFixed(0),
      grossProfit: total.revenue.minus(total.cost).toFixed(0),
    };
  });
}

export function aggregateDailySalesBuckets(params: {
  days: SalesDayTotal[];
  fromYmd: string;
  toYmd: string;
}): SalesChartBucketDto[] {
  const slots = [];
  for (let ymd = params.fromYmd; ymd <= params.toYmd; ymd = addDaysToYmd(ymd, 1)) {
    slots.push({ key: ymd, label: formatDayChartLabel(ymd) });
  }
  return buildChartBuckets(params.days, slots, (ymd) => ymd);
}

export function aggregateWeeklySalesBuckets(params: {
  days: SalesDayTotal[];
  fromYmd: string;
  toYmd: string;
}): SalesChartBucketDto[] {
  const slots = [];
  for (let ymd = params.fromYmd; ymd <= params.toYmd; ymd = addDaysToYmd(ymd, 7)) {
    slots.push({ key: ymd, label: formatDayChartLabel(ymd) });
  }
  return buildChartBuckets(params.days, slots, getMondayYmd);
}

export function aggregateMonthlySalesBuckets(params: {
  days: SalesDayTotal[];
  endYm: string;
  monthsCount?: number;
}): SalesChartBucketDto[] {
  const count = Math.max(1, params.monthsCount ?? 12);
  const [endYear, endMonth] = params.endYm.split("-").map(Number);
  const slots = Array.from({ length: count }, (_, index) => {
    const month = new Date(Date.UTC(endYear, endMonth - count + index, 1));
    const ym = formatUtcYmd(month).slice(0, 7);
    return { key: ym, label: formatMonthChartLabel(ym) };
  });
  return buildChartBuckets(params.days, slots, (ymd) => ymd.slice(0, 7));
}

export function aggregateYearlySalesBuckets(params: {
  days: SalesDayTotal[];
  fromYear: number;
  toYear: number;
}): SalesChartBucketDto[] {
  const slots = [];
  for (let year = params.fromYear; year <= params.toYear; year += 1) {
    slots.push({ key: String(year), label: String(year) });
  }
  return buildChartBuckets(params.days, slots, (ymd) => ymd.slice(0, 4));
}

export async function getSalesReport(
  params: {
    range: ResolvedReportRange;
    source: ReportSourceFilter;
    page: number;
    includeAllTransactions?: boolean;
    includeCharts?: boolean;
  },
  db: typeof prisma = prisma,
): Promise<SalesReportDto> {
  const chartRanges = params.includeCharts
    ? resolveChartRanges(params.range)
    : null;

  const where: Prisma.transactionsWhereInput = {
    status: "completed",
    sold_at: {
      not: null,
      gte: params.range.startUtc,
      lt: params.range.endExclusiveUtc,
    },
    source:
      params.source === "all" ? { in: ["pos", "online"] } : params.source,
  };

  // Satu kueri join transactions + transaction_items (tanpa N+1 dan tanpa view v_sales_items)
  const rowsPromise = db.transactions.findMany({
    where,
    select: {
      id: true,
      trx_no: true,
      source: true,
      sold_at: true,
      subtotal: true,
      transaction_items: {
        select: {
          product_id: true,
          product_name: true,
          qty_kg: true,
          unit_cost: true,
          line_total: true,
        },
        orderBy: { id: "asc" },
      },
    },
    orderBy: [{ sold_at: "desc" }, { id: "desc" }],
  });

  const [rows, days] = await Promise.all([
    rowsPromise,
    chartRanges
      ? loadSalesDayTotals(
          {
            start: new Date(`${chartRanges.yearly.fromYear}-01-01T00:00:00+07:00`),
            endExclusive: new Date(
              Math.max(
                chartRanges.monthly.endExclusiveUtc.getTime(),
                new Date(`${chartRanges.weekly.toYmd}T24:00:00+07:00`).getTime(),
              ),
            ),
            source: params.source,
          },
          db,
        )
      : [],
  ]);

  const report = buildSalesReportFromRows({
    rows,
    range: params.range,
    source: params.source,
    page: params.page,
    includeAllTransactions: params.includeAllTransactions,
  });

  if (!chartRanges) {
    return report;
  }

  return {
    ...report,
    charts: {
      daily: {
        fromYmd: chartRanges.daily.fromYmd,
        toYmd: chartRanges.daily.toYmd,
        followsSelectedPeriod: chartRanges.daily.followsSelectedPeriod,
        items: aggregateDailySalesBuckets({
          days,
          fromYmd: chartRanges.daily.fromYmd,
          toYmd: chartRanges.daily.toYmd,
        }),
      },
      monthly: {
        fromYm: chartRanges.monthly.fromYm,
        toYm: chartRanges.monthly.toYm,
        items: aggregateMonthlySalesBuckets({
          days,
          endYm: chartRanges.monthly.toYm,
          monthsCount: 12,
        }),
      },
      weekly: {
        ...chartRanges.weekly,
        items: aggregateWeeklySalesBuckets({ days, ...chartRanges.weekly }),
      },
      yearly: {
        ...chartRanges.yearly,
        items: aggregateYearlySalesBuckets({ days, ...chartRanges.yearly }),
      },
    },
  };
}

/** Ringkasan penjualan hari ini (Asia/Jakarta), sama dengan angka di halaman Laporan. */
export async function getTodaySalesSummary(): Promise<SalesReportSummaryDto> {
  const resolved = resolveJakartaReportRange({ preset: "today" });
  if (!resolved.ok) throw new Error(resolved.message);
  const report = await getSalesReport({ range: resolved.range, source: "all", page: 1 });
  return report.summary;
}

export { mergeReportResponse } from "@/lib/validation/report";
