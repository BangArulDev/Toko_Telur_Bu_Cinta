"use client";

import { useEffect, useRef, useState } from "react";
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
      <section className="flex flex-col gap-4 rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={loading}
                onClick={() => void handlePeriodSelect(opt.value)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                  period === opt.value
                    ? "bg-[#4A2E1B] text-[#FFFDF9]"
                    : "border border-[#D9C3A3] bg-white text-[#4A2E1B] hover:bg-[#F3E6D3]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col items-end gap-1">
            {loading ? (
              <button
                type="button"
                disabled
                className="inline-flex cursor-not-allowed items-center justify-center rounded-xl bg-[#285A24] px-4 py-2 text-xs font-bold text-white opacity-60 sm:text-sm"
              >
                Memuat…
              </button>
            ) : hasUnappliedCustomDates ? (
              <button
                type="button"
                disabled
                className="inline-flex cursor-not-allowed items-center justify-center rounded-xl bg-[#285A24] px-4 py-2 text-xs font-bold text-white opacity-55 sm:text-sm"
              >
                Unduh Excel (.xlsx)
              </button>
            ) : (
              <a
                href={exportUrl}
                className="inline-flex items-center justify-center rounded-xl bg-[#285A24] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1F461C] sm:text-sm"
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

        <div className="flex flex-wrap items-end justify-between gap-4 border-t border-[#F0E3D1] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[#7A5436]">Sumber:</span>
            {SOURCE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={loading}
                onClick={() => void handleSourceSelect(opt.value)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  source === opt.value
                    ? "bg-[#7A5436] text-[#FFFDF9]"
                    : "border border-[#D9C3A3] bg-white text-[#4A2E1B] hover:bg-[#F3E6D3]"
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
                  className="block text-xs font-semibold text-[#7A5436]"
                >
                  Dari tanggal
                </label>
                <input
                  id="report-from"
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="mt-1 rounded-xl border border-[#CBB18D] bg-white px-3 py-1.5 text-sm text-[#3B2415] focus:border-[#4A2E1B] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="report-to"
                  className="block text-xs font-semibold text-[#7A5436]"
                >
                  Sampai tanggal
                </label>
                <input
                  id="report-to"
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="mt-1 rounded-xl border border-[#CBB18D] bg-white px-3 py-1.5 text-sm text-[#3B2415] focus:border-[#4A2E1B] focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleApplyCustom()}
                className="rounded-xl bg-[#4A2E1B] px-4 py-2 text-xs font-bold text-[#FFFDF9] transition-colors hover:bg-[#3A2314] disabled:opacity-50 sm:text-sm"
              >
                Terapkan
              </button>
            </div>
          ) : null}
        </div>

        <p className="text-xs text-[#7A5436]">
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
          className="rounded-2xl border border-[#D98276] bg-[#FDF1EF] px-4 py-3 text-sm text-[#8F291E]"
        >
          {errorMessage}
        </div>
      ) : null}

      <section
        aria-label="Ringkasan laporan"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <div className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-4 shadow-sm">
          <p className="text-xs font-semibold text-[#7A5436]">
            Total Pendapatan
          </p>
          <p className="mt-1 text-xl font-bold text-[#4A2E1B] tabular-nums">
            {formatRupiah(report.summary.revenue)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-4 shadow-sm">
          <p className="text-xs font-semibold text-[#7A5436]">Total Modal</p>
          <p className="mt-1 text-xl font-bold text-[#4A2E1B] tabular-nums">
            {formatRupiah(report.summary.cost)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#B9D8B4] bg-[#F2F9F0] p-4 shadow-sm">
          <p className="text-xs font-semibold text-[#285A24]">Laba kotor</p>
          <p className="mt-1 text-xl font-bold text-[#285A24] tabular-nums">
            {formatRupiah(report.summary.grossProfit)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-4 shadow-sm">
          <p className="text-xs font-semibold text-[#7A5436]">
            Jumlah Transaksi
          </p>
          <p className="mt-1 text-xl font-bold text-[#4A2E1B] tabular-nums">
            {report.summary.transactionCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-4 shadow-sm">
          <p className="text-xs font-semibold text-[#7A5436]">
            Total Kg Terjual
          </p>
          <p className="mt-1 text-xl font-bold text-[#4A2E1B] tabular-nums">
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
            className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-4 shadow-sm"
          >
            <div className="flex items-center justify-between border-b border-[#EFE3D0] pb-2">
              <h2 className="text-sm font-bold text-[#4A2E1B]">
                Penjualan {label}
              </h2>
              <span className="text-xs font-semibold text-[#7A5436] tabular-nums">
                {data.transactionCount} transaksi • {formatKg(data.totalQtyKg)}
              </span>
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-xs sm:text-sm">
              <div>
                <dt className="text-[#7A5436]">Pendapatan</dt>
                <dd className="font-bold text-[#3B2415] tabular-nums">
                  {formatRupiah(data.revenue)}
                </dd>
              </div>
              <div>
                <dt className="text-[#7A5436]">Modal</dt>
                <dd className="font-semibold text-[#5C3D26] tabular-nums">
                  {formatRupiah(data.cost)}
                </dd>
              </div>
              <div>
                <dt className="text-[#285A24]">Laba kotor</dt>
                <dd className="font-bold text-[#285A24] tabular-nums">
                  {formatRupiah(data.grossProfit)}
                </dd>
              </div>
            </dl>
          </div>
        ))}
      </section>

      {report.charts ? <AdminReportCharts charts={report.charts} /> : null}

      {report.summary.transactionCount === 0 ? (
        <section className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-8 text-center shadow-sm">
          <h2 className="text-lg font-bold text-[#4A2E1B]">
            Belum ada penjualan pada periode yang dipilih
          </h2>
          <p className="mt-1.5 text-sm text-[#6B4A31]">
            Hanya transaksi kasir selesai dan pesanan online berstatus Selesai
            yang dihitung dalam laporan.
          </p>
        </section>
      ) : (
        <>
          <section className="overflow-hidden rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] shadow-sm">
            <div className="border-b border-[#EFE3D0] px-5 py-3.5">
              <h2 className="text-base font-bold text-[#4A2E1B]">
                Ringkasan per Produk
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-[#EFE3D0] bg-[#FAF2E6] text-xs font-semibold uppercase tracking-wide text-[#6B4A31]">
                  <tr>
                    <th className="px-5 py-3">Nama Produk</th>
                    <th className="px-4 py-3 text-right">Terjual (kg)</th>
                    <th className="px-4 py-3 text-right">Pendapatan</th>
                    <th className="px-4 py-3 text-right">Modal</th>
                    <th className="px-5 py-3 text-right">Laba kotor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1E6D6]">
                  {report.products.map((prod) => (
                    <tr key={prod.productId} className="hover:bg-[#FDF8F0]">
                      <td className="px-5 py-3 font-semibold text-[#3B2415]">
                        {prod.productName}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[#3B2415]">
                        {formatKgValue(prod.qtyKg)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium text-[#3B2415]">
                        {formatRupiahUpToTwoDecimals(prod.revenue)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[#5C3D26]">
                        {formatRupiahUpToTwoDecimals(prod.cost)}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums font-semibold text-[#285A24]">
                        {formatRupiahUpToTwoDecimals(prod.grossProfit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-[#E5D5BE] bg-[#FAF2E6]/60 text-sm">
                  <tr>
                    <td className="px-5 py-2.5 font-medium text-[#5C3D26]">
                      Selisih pembulatan
                    </td>
                    <td className="px-4 py-2.5 text-right text-[#7A5436]">-</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-medium text-[#5C3D26]">
                      {formatSignedRupiahUpToTwoDecimals(
                        report.summary.roundingDiff,
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-medium text-[#5C3D26]">
                      {formatSignedRupiahUpToTwoDecimals(
                        report.summary.costRoundingDiff,
                      )}
                    </td>
                    <td className="px-5 py-2.5 text-right tabular-nums font-medium text-[#5C3D26]">
                      {formatSignedRupiahUpToTwoDecimals(
                        report.summary.grossProfitRoundingDiff,
                      )}
                    </td>
                  </tr>
                  <tr className="border-t border-[#D9C3A3] font-bold text-[#4A2E1B]">
                    <td className="px-5 py-3">Total Periode</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatKgValue(report.summary.totalQtyKg)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatRupiah(report.summary.revenue)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-[#5C3D26]">
                      {formatRupiah(report.summary.cost)}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-[#285A24]">
                      {formatRupiah(report.summary.grossProfit)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE3D0] px-5 py-3.5">
              <h2 className="text-base font-bold text-[#4A2E1B]">
                Rincian per Transaksi ({report.transactions.totalItems})
              </h2>
              <span className="text-xs text-[#7A5436]">
                Halaman {report.transactions.page} dari{" "}
                {report.transactions.totalPages}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="border-b border-[#EFE3D0] bg-[#FAF2E6] text-xs font-semibold uppercase tracking-wide text-[#6B4A31]">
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
                <tbody className="divide-y divide-[#F1E6D6]">
                  {report.transactions.items.map((row) => (
                    <tr key={row.id} className="hover:bg-[#FDF8F0]">
                      <td className="px-5 py-3 text-[#3B2415]">
                        {formatYmdIndo(row.jakartaDateYmd)}
                      </td>
                      <td className="px-4 py-3 text-[#5C3D26]">
                        {row.jakartaTimeWib}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-[#4A2E1B]">
                        {row.trxNo}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            row.source === "pos"
                              ? "bg-[#F3E6D3] text-[#4A2E1B]"
                              : "bg-[#E7F3FF] text-[#115089]"
                          }`}
                        >
                          {row.source === "pos" ? "Kasir" : "Online"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[#3B2415]">
                        {formatKgValue(row.qtyKg)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium text-[#3B2415]">
                        {formatRupiah(row.revenue)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[#5C3D26]">
                        {formatRupiah(row.cost)}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums font-semibold text-[#285A24]">
                        {formatRupiah(row.grossProfit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {report.transactions.totalPages > 1 ? (
              <div className="flex items-center justify-between border-t border-[#EFE3D0] px-5 py-3.5 text-sm">
                <button
                  type="button"
                  disabled={loading || report.transactions.page <= 1}
                  onClick={() =>
                    void handlePageChange(report.transactions.page - 1)
                  }
                  className="rounded-xl border border-[#CBB18D] bg-white px-4 py-1.5 text-xs font-semibold text-[#4A2E1B] hover:bg-[#F3E6D3] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Sebelumnya
                </button>
                <span className="text-xs text-[#7A5436]">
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
                  className="rounded-xl border border-[#CBB18D] bg-white px-4 py-1.5 text-xs font-semibold text-[#4A2E1B] hover:bg-[#F3E6D3] disabled:cursor-not-allowed disabled:opacity-45"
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
