import { z } from "zod";

export const REPORT_PERIOD_PRESETS = [
  "today",
  "yesterday",
  "7d",
  "this_month",
  "last_month",
  "custom",
] as const;

export type ReportPeriodPreset = (typeof REPORT_PERIOD_PRESETS)[number];

export const REPORT_SOURCE_FILTERS = ["all", "pos", "online"] as const;
export type ReportSourceFilter = (typeof REPORT_SOURCE_FILTERS)[number];

export const REPORT_PAGE_SIZE = 50;
export const MAX_CUSTOM_REPORT_DAYS = 366;

const JAKARTA_PARTS_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export type JakartaDateTimeParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  ymd: string;
  hhmm: string;
  hhmmWib: string;
};

export function getJakartaDateTimeParts(date: Date = new Date()): JakartaDateTimeParts {
  const parts = JAKARTA_PARTS_FORMATTER.formatToParts(date);
  const getPart = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "00";

  const yearStr = getPart("year");
  const monthStr = getPart("month");
  const dayStr = getPart("day");
  const hourStr = getPart("hour");
  const minuteStr = getPart("minute");
  const secondStr = getPart("second");

  return {
    year: Number(yearStr),
    month: Number(monthStr),
    day: Number(dayStr),
    hour: Number(hourStr),
    minute: Number(minuteStr),
    second: Number(secondStr),
    ymd: `${yearStr}-${monthStr}-${dayStr}`,
    hhmm: `${hourStr}:${minuteStr}`,
    hhmmWib: `${hourStr}:${minuteStr} WIB`,
  };
}

export function formatUtcYmd(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, "0");
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isValidYmd(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const [y, m, d] = ymd.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return formatUtcYmd(utc) === ymd;
}

export function addDaysToYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return formatUtcYmd(shifted);
}

export function jakartaYmdToCalendarUtcDate(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function diffDaysInclusive(fromYmd: string, toYmd: string): number {
  const startMs = jakartaYmdToCalendarUtcDate(fromYmd).getTime();
  const endMs = jakartaYmdToCalendarUtcDate(toYmd).getTime();
  return Math.floor((endMs - startMs) / (24 * 60 * 60 * 1000)) + 1;
}

export function validateCustomDateRange(
  fromRaw: string | null | undefined,
  toRaw: string | null | undefined,
):
  | { ok: true; fromYmd: string; toYmd: string }
  | { ok: false; message: string } {
  const fromYmd = fromRaw?.trim() ?? "";
  const toYmd = toRaw?.trim() ?? "";
  if (!isValidYmd(fromYmd) || !isValidYmd(toYmd)) {
    return {
      ok: false,
      message:
        "Tanggal awal dan tanggal akhir wajib diisi dengan format yang valid.",
    };
  }
  if (fromYmd > toYmd) {
    return {
      ok: false,
      message: "Tanggal awal tidak boleh lebih besar dari tanggal akhir.",
    };
  }
  if (diffDaysInclusive(fromYmd, toYmd) > MAX_CUSTOM_REPORT_DAYS) {
    return {
      ok: false,
      message: `Rentang tanggal kustom maksimal ${MAX_CUSTOM_REPORT_DAYS} hari.`,
    };
  }
  return { ok: true, fromYmd, toYmd };
}

export type ResolvedChartRanges = {
  daily: {
    fromYmd: string;
    toYmd: string;
    followsSelectedPeriod: boolean;
    startUtc: Date;
    endExclusiveUtc: Date;
  };
  monthly: {
    fromYm: string;
    toYm: string;
    startUtc: Date;
    endExclusiveUtc: Date;
  };
  /** 12 minggu (Senin sampai Minggu), berakhir pada minggu tanggal akhir. */
  weekly: { fromYmd: string; toYmd: string };
  yearly: { fromYear: number; toYear: number };
};

const WEEKLY_CHART_WEEKS = 12;
const YEARLY_CHART_YEARS = 5;

export function getMondayYmd(ymd: string): string {
  const daysSinceMonday = (jakartaYmdToCalendarUtcDate(ymd).getUTCDay() + 6) % 7;
  return addDaysToYmd(ymd, -daysSinceMonday);
}

export function resolveChartRanges(range: ResolvedReportRange): ResolvedChartRanges {
  const daySpan = diffDaysInclusive(range.fromYmd, range.toYmd);
  const useSelectedForDaily =
    range.preset !== "today" &&
    range.preset !== "yesterday" &&
    daySpan > 1 &&
    daySpan <= 60;

  const dailyFromYmd = useSelectedForDaily
    ? range.fromYmd
    : addDaysToYmd(range.toYmd, -29);
  const dailyToYmd = range.toYmd;
  const dailyStartUtc = new Date(`${dailyFromYmd}T00:00:00+07:00`);
  const dailyEndDayStartUtc = new Date(`${dailyToYmd}T00:00:00+07:00`);
  const dailyEndExclusiveUtc = new Date(
    dailyEndDayStartUtc.getTime() + 24 * 60 * 60 * 1000,
  );

  const endYear = Number(range.toYmd.slice(0, 4));
  const endMonth = Number(range.toYmd.slice(5, 7));
  const startMonthDate = new Date(Date.UTC(endYear, endMonth - 12, 1));
  const endNextMonthDate = new Date(Date.UTC(endYear, endMonth, 1));

  const fromYm = formatUtcYmd(startMonthDate).slice(0, 7);
  const toYm = range.toYmd.slice(0, 7);

  const monthlyStartUtc = new Date(`${fromYm}-01T00:00:00+07:00`);
  const monthlyEndExclusiveUtc = new Date(
    `${formatUtcYmd(endNextMonthDate)}T00:00:00+07:00`,
  );

  const lastMondayYmd = getMondayYmd(range.toYmd);

  return {
    weekly: {
      fromYmd: addDaysToYmd(lastMondayYmd, -7 * (WEEKLY_CHART_WEEKS - 1)),
      toYmd: addDaysToYmd(lastMondayYmd, 6),
    },
    yearly: {
      fromYear: endYear - (YEARLY_CHART_YEARS - 1),
      toYear: endYear,
    },
    daily: {
      fromYmd: dailyFromYmd,
      toYmd: dailyToYmd,
      followsSelectedPeriod: useSelectedForDaily,
      startUtc: dailyStartUtc,
      endExclusiveUtc: dailyEndExclusiveUtc,
    },
    monthly: {
      fromYm,
      toYm,
      startUtc: monthlyStartUtc,
      endExclusiveUtc: monthlyEndExclusiveUtc,
    },
  };
}

export type ResolvedReportRange = {
  preset: ReportPeriodPreset;
  fromYmd: string;
  toYmd: string;
  startUtc: Date;
  endExclusiveUtc: Date;
};

export function resolveJakartaReportRange(params: {
  preset: ReportPeriodPreset;
  from?: string | null;
  to?: string | null;
  now?: Date;
}):
  | { ok: true; range: ResolvedReportRange }
  | { ok: false; message: string } {
  const jakartaNow = getJakartaDateTimeParts(params.now);
  const todayYmd = jakartaNow.ymd;

  let fromYmd: string;
  let toYmd: string;

  switch (params.preset) {
    case "today": {
      fromYmd = todayYmd;
      toYmd = todayYmd;
      break;
    }
    case "yesterday": {
      const yest = addDaysToYmd(todayYmd, -1);
      fromYmd = yest;
      toYmd = yest;
      break;
    }
    case "7d": {
      fromYmd = addDaysToYmd(todayYmd, -6);
      toYmd = todayYmd;
      break;
    }
    case "this_month": {
      const monthStr = String(jakartaNow.month).padStart(2, "0");
      fromYmd = `${jakartaNow.year}-${monthStr}-01`;
      toYmd = todayYmd;
      break;
    }
    case "last_month": {
      const firstPrev = new Date(
        Date.UTC(jakartaNow.year, jakartaNow.month - 2, 1),
      );
      const lastPrev = new Date(
        Date.UTC(jakartaNow.year, jakartaNow.month - 1, 0),
      );
      fromYmd = formatUtcYmd(firstPrev);
      toYmd = formatUtcYmd(lastPrev);
      break;
    }
    case "custom": {
      const checked = validateCustomDateRange(params.from, params.to);
      if (!checked.ok) {
        return checked;
      }
      fromYmd = checked.fromYmd;
      toYmd = checked.toYmd;
      break;
    }
  }

  const startUtc = new Date(`${fromYmd}T00:00:00+07:00`);
  const endDayStartUtc = new Date(`${toYmd}T00:00:00+07:00`);
  const endExclusiveUtc = new Date(endDayStartUtc.getTime() + 24 * 60 * 60 * 1000);

  return {
    ok: true,
    range: {
      preset: params.preset,
      fromYmd,
      toYmd,
      startUtc,
      endExclusiveUtc,
    },
  };
}

const reportQuerySchema = z.object({
  period: z
    .enum(REPORT_PERIOD_PRESETS, {
      message: "Pilihan periode laporan tidak valid.",
    })
    .default("today"),
  from: z.string().optional(),
  to: z.string().optional(),
  source: z
    .enum(REPORT_SOURCE_FILTERS, {
      message: "Pilihan sumber laporan tidak valid.",
    })
    .default("all"),
  page: z
    .union([z.string(), z.number(), z.undefined()])
    .transform((val) => {
      if (val === undefined || val === "") return 1;
      const num = typeof val === "number" ? val : Number(val);
      return Number.isInteger(num) && num >= 1 ? num : NaN;
    })
    .refine((val) => Number.isFinite(val) && val >= 1, {
      message: "Nomor halaman tidak valid.",
    }),
});

export type ParsedReportRequest = {
  range: ResolvedReportRange;
  source: ReportSourceFilter;
  page: number;
  includeCharts: boolean;
};

export function parseReportSearchParams(
  searchParams: URLSearchParams,
  now?: Date,
):
  | { ok: true; data: ParsedReportRequest }
  | { ok: false; message: string } {
  const parsed = reportQuerySchema.safeParse({
    period: searchParams.get("period") ?? "today",
    from: searchParams.get("from") ?? undefined,
    to: searchParams.get("to") ?? undefined,
    source: searchParams.get("source") ?? "all",
    page: searchParams.get("page") ?? undefined,
  });

  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? "Parameter laporan tidak valid.",
    };
  }

  const rangeRes = resolveJakartaReportRange({
    preset: parsed.data.period,
    from: parsed.data.from,
    to: parsed.data.to,
    now,
  });
  if (!rangeRes.ok) {
    return rangeRes;
  }

  const includeCharts =
    searchParams.get("charts") !== "0" && parsed.data.page === 1;

  return {
    ok: true,
    data: {
      range: rangeRes.range,
      source: parsed.data.source,
      page: parsed.data.page,
      includeCharts,
    },
  };
}

export function mergeReportResponse<T extends { charts?: unknown }>(
  previous: T,
  next: T,
): T {
  if (next.charts) {
    return next;
  }
  return {
    ...next,
    charts: previous.charts,
  };
}
