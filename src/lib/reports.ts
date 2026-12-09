import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";
import {
  addDaysToYmd,
  formatUtcYmd,
  getJakartaDateTimeParts,
  REPORT_PAGE_SIZE,
  type ReportPeriodPreset,
  type ReportSourceFilter,
  resolveChartRanges,
  type ResolvedReportRange,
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

type BucketAccumulator = {
  key: string;
  label: string;
  transactionCount: number;
  qtyKg: Decimal;
  revenue: Decimal;
  cost: Decimal;
  grossProfit: Decimal;
};

function finalizeChartBuckets(
  buckets: BucketAccumulator[],
): SalesChartBucketDto[] {
  return buckets.map((b) => ({
    key: b.key,
    label: b.label,
    transactionCount: b.transactionCount,
    totalQtyKg: b.qtyKg.toFixed(2),
    revenue: b.revenue.toFixed(0),
    cost: b.cost.toFixed(0),
    grossProfit: b.grossProfit.toFixed(0),
  }));
}

export function aggregateDailySalesBuckets(params: {
  rows: ReportTransactionRecord[];
  fromYmd: string;
  toYmd: string;
}): SalesChartBucketDto[] {
  const ordered: BucketAccumulator[] = [];
  const byKey = new Map<string, BucketAccumulator>();

  let cursor = params.fromYmd;
  while (cursor <= params.toYmd) {
    const bucket: BucketAccumulator = {
      key: cursor,
      label: formatDayChartLabel(cursor),
      transactionCount: 0,
      qtyKg: ZERO_KG,
      revenue: ZERO_RUPIAH,
      cost: ZERO_RUPIAH,
      grossProfit: ZERO_RUPIAH,
    };
    ordered.push(bucket);
    byKey.set(cursor, bucket);
    cursor = addDaysToYmd(cursor, 1);
  }

  for (const trx of params.rows) {
    if (!trx.sold_at) continue;
    const ymd = getJakartaDateTimeParts(trx.sold_at).ymd;
    const bucket = byKey.get(ymd);
    if (!bucket) continue;

    const calc = computeTransactionReportValues(trx);
    bucket.transactionCount += 1;
    bucket.qtyKg = bucket.qtyKg.plus(calc.qtyKgDec);
    bucket.revenue = bucket.revenue.plus(calc.revenueDec);
    bucket.cost = bucket.cost.plus(calc.costDec);
    bucket.grossProfit = bucket.grossProfit.plus(calc.grossProfitDec);
  }

  return finalizeChartBuckets(ordered);
}

export function aggregateMonthlySalesBuckets(params: {
  rows: ReportTransactionRecord[];
  endYm: string;
  monthsCount?: number;
}): SalesChartBucketDto[] {
  const count = Math.max(1, params.monthsCount ?? 12);
  const [endYear, endMonth] = params.endYm.split("-").map(Number);

  const ordered: BucketAccumulator[] = [];
  const byKey = new Map<string, BucketAccumulator>();

  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const dt = new Date(Date.UTC(endYear, endMonth - 1 - offset, 1));
    const ym = formatUtcYmd(dt).slice(0, 7);
    const bucket: BucketAccumulator = {
      key: ym,
      label: formatMonthChartLabel(ym),
      transactionCount: 0,
      qtyKg: ZERO_KG,
      revenue: ZERO_RUPIAH,
      cost: ZERO_RUPIAH,
      grossProfit: ZERO_RUPIAH,
    };
    ordered.push(bucket);
    byKey.set(ym, bucket);
  }

  for (const trx of params.rows) {
    if (!trx.sold_at) continue;
    const ym = getJakartaDateTimeParts(trx.sold_at).ymd.slice(0, 7);
    const bucket = byKey.get(ym);
    if (!bucket) continue;

    const calc = computeTransactionReportValues(trx);
    bucket.transactionCount += 1;
    bucket.qtyKg = bucket.qtyKg.plus(calc.qtyKgDec);
    bucket.revenue = bucket.revenue.plus(calc.revenueDec);
    bucket.cost = bucket.cost.plus(calc.costDec);
    bucket.grossProfit = bucket.grossProfit.plus(calc.grossProfitDec);
  }

  return finalizeChartBuckets(ordered);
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

  let queryStartMs = params.range.startUtc.getTime();
  let queryEndMs = params.range.endExclusiveUtc.getTime();

  if (chartRanges) {
    queryStartMs = Math.min(
      queryStartMs,
      chartRanges.daily.startUtc.getTime(),
      chartRanges.monthly.startUtc.getTime(),
    );
    queryEndMs = Math.max(
      queryEndMs,
      chartRanges.daily.endExclusiveUtc.getTime(),
      chartRanges.monthly.endExclusiveUtc.getTime(),
    );
  }

  const where: Prisma.transactionsWhereInput = {
    status: "completed",
    sold_at: {
      not: null,
      gte: new Date(queryStartMs),
      lt: new Date(queryEndMs),
    },
    source:
      params.source === "all" ? { in: ["pos", "online"] } : params.source,
  };

  // Satu kueri join transactions + transaction_items (tanpa N+1 dan tanpa view v_sales_items)
  const rows = await db.transactions.findMany({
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

  const periodStartMs = params.range.startUtc.getTime();
  const periodEndMs = params.range.endExclusiveUtc.getTime();
  const periodRows = chartRanges
    ? rows.filter((row) => {
        if (!row.sold_at) return false;
        const ms = row.sold_at.getTime();
        return ms >= periodStartMs && ms < periodEndMs;
      })
    : rows;

  const report = buildSalesReportFromRows({
    rows: periodRows,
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
          rows,
          fromYmd: chartRanges.daily.fromYmd,
          toYmd: chartRanges.daily.toYmd,
        }),
      },
      monthly: {
        fromYm: chartRanges.monthly.fromYm,
        toYm: chartRanges.monthly.toYm,
        items: aggregateMonthlySalesBuckets({
          rows,
          endYm: chartRanges.monthly.toYm,
          monthsCount: 12,
        }),
      },
    },
  };
}

export { mergeReportResponse } from "@/lib/validation/report";
