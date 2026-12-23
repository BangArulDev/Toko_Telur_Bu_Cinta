"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  formatKg,
  formatKgValue,
  formatRupiah,
  formatRupiahUpToTwoDecimals,
  formatSignedRupiahUpToTwoDecimals,
} from "@/lib/format";
import type { SalesReportDto } from "@/lib/reports";
import {
  mergeReportResponse,
  type ReportPeriodPreset,
  type ReportSourceFilter,
  validateCustomDateRange,
} from "@/lib/validation/report";
import { AdminReportCharts } from "./admin-report-charts";
import { PrintReceiptButton } from "./print-receipt-button";

const PERIOD_OPTIONS: Array<{ value: ReportPeriodPreset; label: string }> = [
  { value: "today", label: "Hari ini" },
  { value: "yesterday", label: "Kemarin" },
  { value: "7d", label: "7 hari terakhir" },
  { value: "this_month", label: "Bulan ini" },
  { value: "last_month", label: "Bulan lalu" },
  { value: "custom", label: "Kustom" },
];

const SOURCE_OPTIONS: Array<{ value: ReportSourceFilter; label: string }> = [
  { value: "all", label: "Semua" },
  { value: "pos", label: "Kasir" },
  { value: "online", label: "Online" },
];

const ID_MONTHS = [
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

function formatYmdIndo(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  return `${String(d).padStart(2, "0")} ${ID_MONTHS[m - 1] ?? ""} ${y}`;
}

export function AdminReportsView({
  initialReport,
}: {
  initialReport: SalesReportDto;
}) {
  const [report, setReport] = useState<SalesReportDto>(initialReport);
  const [period, setPeriod] = useState<ReportPeriodPreset>(
    initialReport.period.preset,
  );
  const [customFrom, setCustomFrom] = useState(initialReport.period.fromYmd);
  const [customTo, setCustomTo] = useState(initialReport.period.toYmd);
  const [source, setSource] = useState<ReportSourceFilter>(initialReport.source);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  function buildQueryString(params: {
    nextPeriod: ReportPeriodPreset;
    nextFrom: string;
    nextTo: string;
    nextSource: ReportSourceFilter;
    nextPage?: number;
    skipCharts?: boolean;
  }): string {
    const search = new URLSearchParams();
    search.set("period", params.nextPeriod);
    search.set("source", params.nextSource);
    if (params.nextPeriod === "custom") {
      search.set("from", params.nextFrom);
      search.set("to", params.nextTo);
    }
    if (params.nextPage && params.nextPage > 1) {
      search.set("page", String(params.nextPage));
    }
    if (params.skipCharts) {
      search.set("charts", "0");
    }
    return search.toString();
  }

  async function loadReport(params: {
    nextPeriod: ReportPeriodPreset;
    nextFrom: string;
    nextTo: string;
    nextSource: ReportSourceFilter;
    nextPage: number;
    skipCharts?: boolean;
  }) {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setErrorMessage(null);
    setLoading(true);
    try {
      const qs = buildQueryString(params);
      const response = await fetch(`/api/v1/reports?${qs}`, {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      });
      const data = (await response.json().catch(() => null)) as {
        report?: SalesReportDto;
        error?: { message?: string };
      } | null;

      if (controller.signal.aborted) return;

      if (!response.ok || !data?.report) {
        setErrorMessage(
          data?.error?.message ?? "Gagal memuat laporan penjualan.",
        );
        return;
      }

      const incomingReport = data.report;
      setReport((prev) => mergeReportResponse(prev, incomingReport));
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError")
      ) {
        return;
      }
      setErrorMessage("Tidak dapat terhubung ke server untuk memuat laporan.");
    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
      }
    }
  }

  async function handlePeriodSelect(nextPeriod: ReportPeriodPreset) {
    setPeriod(nextPeriod);
    setErrorMessage(null);
    if (nextPeriod === "custom") {
      return;
    }
    await loadReport({
      nextPeriod,
      nextFrom: customFrom,
      nextTo: customTo,
      nextSource: source,
      nextPage: 1,
    });
  }

  async function handleSourceSelect(nextSource: ReportSourceFilter) {
    setSource(nextSource);
    if (period === "custom") {
      const checked = validateCustomDateRange(customFrom, customTo);
      if (!checked.ok) {
        setErrorMessage(checked.message);
        return;
      }
    }
    await loadReport({
      nextPeriod: period,
      nextFrom: customFrom,
      nextTo: customTo,
      nextSource,
      nextPage: 1,
    });
  }

  async function handleApplyCustom() {
    const checked = validateCustomDateRange(customFrom, customTo);
    if (!checked.ok) {
      setErrorMessage(checked.message);
      return;
    }
    await loadReport({
      nextPeriod: "custom",
      nextFrom: checked.fromYmd,
      nextTo: checked.toYmd,
      nextSource: source,
      nextPage: 1,
    });
  }

  async function handlePageChange(nextPage: number) {
    await loadReport({
      nextPeriod: report.period.preset,
      nextFrom: report.period.fromYmd,
      nextTo: report.period.toYmd,
      nextSource: report.source,
      nextPage,
      skipCharts: true,
    });
  }

  const hasUnappliedCustomDates =
    period === "custom" &&
    (report.period.preset !== "custom" ||
      customFrom !== report.period.fromYmd ||
      customTo !== report.period.toYmd);

  const exportUrl = `/api/v1/reports/export?${buildQueryString({
    nextPeriod: report.period.preset,
    nextFrom: report.period.fromYmd,
    nextTo: report.period.toYmd,
    nextSource: report.source,
  })}`;

  return (
    <div className="flex flex-col gap-6">
      <p className="hidden text-sm print:block">
        Periode {formatYmdIndo(report.period.fromYmd)} s.d.{" "}
        {formatYmdIndo(report.period.toYmd)}, sumber:{" "}
        {SOURCE_OPTIONS.find((opt) => opt.value === report.source)?.label}
      </p>
      <section className="flex flex-col gap-4 rounded-xl border border-line bg-paper p-5 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={loading}
                onClick={() => void handlePeriodSelect(opt.value)}
                className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                  period === opt.value
                    ? "bg-primary text-paper"
                    : "border border-edge bg-white text-primary hover:bg-sage"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <PrintReceiptButton />
            {loading ? (
              <button
                type="button"
                disabled
                className="inline-flex cursor-not-allowed items-center justify-center rounded-md bg-primary px-4 py-2 text-xs font-bold text-white opacity-60 sm:text-sm"
              >
                Memuat…
              </button>
            ) : hasUnappliedCustomDates ? (
              <button
                type="button"
                disabled
                className="inline-flex cursor-not-allowed items-center justify-center rounded-md bg-primary px-4 py-2 text-xs font-bold text-white opacity-55 sm:text-sm"
              >
                Unduh Excel (.xlsx)
              </button>
            ) : (
              <a
                href={exportUrl}
                className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-primary-hover sm:text-sm"
              >
                Unduh Excel (.xlsx)
              </a>
            )}
            {hasUnappliedCustomDates && !loading ? (
              <span className="text-xs font-medium text-[#8A5300]">
                Terapkan filter dulu
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4 border-t border-line pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted">Sumber:</span>
            {SOURCE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={loading}
                onClick={() => void handleSourceSelect(opt.value)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  source === opt.value
                    ? "bg-muted text-paper"
                    : "border border-edge bg-white text-primary hover:bg-sage"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {period === "custom" ? (
            <div className="flex flex-wrap items-end gap-2.5">
              <div>
                <label
                  htmlFor="report-from"
                  className="block text-xs font-semibold text-muted"
                >
                  Dari tanggal
                </label>
                <input
                  id="report-from"
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="mt-1 rounded-md border border-edge bg-white px-3 py-1.5 text-sm text-ink focus:border-primary focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="report-to"
                  className="block text-xs font-semibold text-muted"
                >
                  Sampai tanggal
                </label>
                <input
                  id="report-to"
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="mt-1 rounded-md border border-edge bg-white px-3 py-1.5 text-sm text-ink focus:border-primary focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleApplyCustom()}
                className="rounded-md bg-primary px-4 py-2 text-xs font-bold text-paper transition-colors hover:bg-primary-hover disabled:opacity-50 sm:text-sm"
              >
                Terapkan
              </button>
            </div>
          ) : null}
        </div>

        <p className="text-xs text-muted">
          Periode tampil:{" "}
          <strong>
            {formatYmdIndo(report.period.fromYmd)} s.d.{" "}
            {formatYmdIndo(report.period.toYmd)}
          </strong>{" "}
          (zona waktu Asia/Jakarta)
          {loading ? " • Memuat data..." : ""}
        </p>
      </section>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          {errorMessage}
        </div>
      ) : null}

      <section
        aria-label="Ringkasan laporan"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <div className="rounded-xl border border-line bg-paper p-4">
          <p className="text-xs font-semibold text-muted">
            Total Pendapatan
          </p>
          <p className="mt-1 text-xl font-bold text-primary tabular-nums">
            {formatRupiah(report.summary.revenue)}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-paper p-4">
          <p className="text-xs font-semibold text-muted">Total Modal</p>
          <p className="mt-1 text-xl font-bold text-primary tabular-nums">
            {formatRupiah(report.summary.cost)}
          </p>
        </div>
        <div className="rounded-xl border border-success-line bg-success-soft p-4">
          <p className="text-xs font-semibold text-success">Laba kotor</p>
          <p className="mt-1 text-xl font-bold text-success tabular-nums">
            {formatRupiah(report.summary.grossProfit)}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-paper p-4">
          <p className="text-xs font-semibold text-muted">
            Jumlah Transaksi
          </p>
          <p className="mt-1 text-xl font-bold text-primary tabular-nums">
            {report.summary.transactionCount}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-paper p-4">
          <p className="text-xs font-semibold text-muted">
            Total Kg Terjual
          </p>
          <p className="mt-1 text-xl font-bold text-primary tabular-nums">
            {formatKg(report.summary.totalQtyKg)}
          </p>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {(
          [
            ["Kasir", report.summary.bySource.pos],
            ["Online", report.summary.bySource.online],
          ] as const
        ).map(([label, data]) => (
          <div
            key={label}
            className="rounded-xl border border-line bg-paper p-4"
          >
            <div className="flex items-center justify-between border-b border-line pb-2">
              <h2 className="text-sm font-bold text-primary">
                Penjualan {label}
              </h2>
              <span className="text-xs font-semibold text-muted tabular-nums">
                {data.transactionCount} transaksi • {formatKg(data.totalQtyKg)}
              </span>
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-xs sm:text-sm">
              <div>
                <dt className="text-muted">Pendapatan</dt>
                <dd className="font-bold text-ink tabular-nums">
                  {formatRupiah(data.revenue)}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Modal</dt>
                <dd className="font-semibold text-soft tabular-nums">
                  {formatRupiah(data.cost)}
                </dd>
              </div>
              <div>
                <dt className="text-success">Laba kotor</dt>
                <dd className="font-bold text-success tabular-nums">
                  {formatRupiah(data.grossProfit)}
                </dd>
              </div>
            </dl>
          </div>
        ))}
      </section>

      {report.charts ? <AdminReportCharts charts={report.charts} /> : null}

      {report.summary.transactionCount === 0 ? (
        <section className="rounded-xl border border-line bg-paper p-8 text-center">
          <h2 className="text-lg font-serif font-medium text-primary">
            Belum ada penjualan pada periode yang dipilih
          </h2>
          <p className="mt-1.5 text-sm text-muted">
            Hanya transaksi kasir selesai dan pesanan online berstatus Selesai
            yang dihitung dalam laporan.
          </p>
        </section>
      ) : (
        <>
          <section className="overflow-hidden rounded-xl border border-line bg-paper">
            <div className="border-b border-line px-5 py-3.5">
              <h2 className="text-lg font-serif font-medium text-primary">
                Ringkasan per Produk
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-line bg-tint text-xs font-semibold text-muted">
                  <tr>
                    <th className="px-5 py-3">Nama Produk</th>
                    <th className="px-4 py-3 text-right">Terjual (kg)</th>
                    <th className="px-4 py-3 text-right">Pendapatan</th>
                    <th className="px-4 py-3 text-right">Modal</th>
                    <th className="px-5 py-3 text-right">Laba kotor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {report.products.map((prod) => (
                    <tr key={prod.productId} className="hover:bg-tint">
                      <td className="px-5 py-3 font-semibold text-ink">
                        {prod.productName}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink">
                        {formatKgValue(prod.qtyKg)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium text-ink">
                        {formatRupiahUpToTwoDecimals(prod.revenue)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-soft">
                        {formatRupiahUpToTwoDecimals(prod.cost)}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums font-semibold text-success">
                        {formatRupiahUpToTwoDecimals(prod.grossProfit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-line bg-tint/60 text-sm">
                  <tr>
                    <td className="px-5 py-2.5 font-medium text-soft">
                      Selisih pembulatan
                    </td>
                    <td className="px-4 py-2.5 text-right text-muted">-</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-medium text-soft">
                      {formatSignedRupiahUpToTwoDecimals(
                        report.summary.roundingDiff,
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-medium text-soft">
                      {formatSignedRupiahUpToTwoDecimals(
                        report.summary.costRoundingDiff,
                      )}
                    </td>
                    <td className="px-5 py-2.5 text-right tabular-nums font-medium text-soft">
                      {formatSignedRupiahUpToTwoDecimals(
                        report.summary.grossProfitRoundingDiff,
                      )}
                    </td>
                  </tr>
                  <tr className="border-t border-edge font-bold text-primary">
                    <td className="px-5 py-3">Total Periode</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatKgValue(report.summary.totalQtyKg)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatRupiah(report.summary.revenue)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-soft">
                      {formatRupiah(report.summary.cost)}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-success">
                      {formatRupiah(report.summary.grossProfit)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <section
            className={`overflow-hidden rounded-xl border border-line bg-paper ${
              report.transactions.totalPages > 1 ? "print:hidden" : ""
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
              <h2 className="text-lg font-serif font-medium text-primary">
                Rincian per Transaksi ({report.transactions.totalItems})
              </h2>
              <span className="text-xs text-muted">
                Halaman {report.transactions.page} dari{" "}
                {report.transactions.totalPages}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="border-b border-line bg-tint text-xs font-semibold text-muted">
                  <tr>
                    <th className="px-5 py-3">Tanggal</th>
                    <th className="px-4 py-3">Jam</th>
                    <th className="px-4 py-3">Nomor</th>
                    <th className="px-4 py-3">Sumber</th>
                    <th className="px-4 py-3 text-right">Kg</th>
                    <th className="px-4 py-3 text-right">Pendapatan</th>
                    <th className="px-4 py-3 text-right">Modal</th>
                    <th className="px-5 py-3 text-right">Laba kotor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {report.transactions.items.map((row) => (
                    <Fragment key={row.id}>
                    <tr>
                      <td className="px-5 py-3 text-ink">
                        {formatYmdIndo(row.jakartaDateYmd)}
                      </td>
                      <td className="px-4 py-3 text-soft">
                        {row.jakartaTimeWib}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-primary">
                        {row.source === "pos" ? (
                          <Link
                            href={`/kasir/struk/${encodeURIComponent(row.trxNo)}`}
                            className="underline underline-offset-2"
                          >
                            {row.trxNo}
                          </Link>
                        ) : (
                          row.trxNo
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            row.source === "pos"
                              ? "bg-sage text-primary"
                              : "bg-[#E7F3FF] text-[#115089]"
                          }`}
                        >
                          {row.source === "pos" ? "Kasir" : "Online"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink">
                        {formatKgValue(row.qtyKg)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium text-ink">
                        {formatRupiah(row.revenue)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-soft">
                        {formatRupiah(row.cost)}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums font-semibold text-success">
                        {formatRupiah(row.grossProfit)}
                      </td>
                    </tr>
                    {row.items.map((item, index) => (
                      <tr key={index} className="border-0! text-xs text-muted">
                        <td colSpan={4} className="px-5 pb-2 text-right">
                          {item.productName}
                        </td>
                        <td className="px-4 pb-2 text-right tabular-nums">
                          {formatKgValue(item.qtyKg)}
                        </td>
                        <td className="px-4 pb-2 text-right tabular-nums">
                          {formatRupiahUpToTwoDecimals(item.revenue)}
                        </td>
                        <td className="px-4 pb-2 text-right tabular-nums">
                          {formatRupiahUpToTwoDecimals(item.cost)}
                        </td>
                        <td className="px-5 pb-2 text-right tabular-nums">
                          {formatRupiahUpToTwoDecimals(item.grossProfit)}
                        </td>
                      </tr>
                    ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            {report.transactions.totalPages > 1 ? (
              <div className="flex items-center justify-between border-t border-line px-5 py-3.5 text-sm">
                <button
                  type="button"
                  disabled={loading || report.transactions.page <= 1}
                  onClick={() =>
                    void handlePageChange(report.transactions.page - 1)
                  }
                  className="rounded-md border border-edge bg-white px-4 py-1.5 text-xs font-semibold text-primary hover:bg-sage disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Sebelumnya
                </button>
                <span className="text-xs text-muted">
                  Halaman {report.transactions.page} dari{" "}
                  {report.transactions.totalPages}
                </span>
                <button
                  type="button"
                  disabled={
                    loading ||
                    report.transactions.page >= report.transactions.totalPages
                  }
                  onClick={() =>
                    void handlePageChange(report.transactions.page + 1)
                  }
                  className="rounded-md border border-edge bg-white px-4 py-1.5 text-xs font-semibold text-primary hover:bg-sage disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Berikutnya
                </button>
              </div>
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}
