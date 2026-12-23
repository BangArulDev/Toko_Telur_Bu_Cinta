"use client";

import Decimal from "decimal.js";
import { formatKgValue, formatRupiah } from "@/lib/format";
import { computeBarChartLayout } from "@/lib/report-chart-layout";
import {
  type SalesChartBucketDto,
  type SalesReportChartsDto,
} from "@/lib/reports";

function SalesBarChartCard({
  title,
  subtitle,
  periodColumnLabel,
  items,
  xLabelStep,
}: {
  title: string;
  subtitle: string;
  periodColumnLabel: string;
  items: SalesChartBucketDto[];
  xLabelStep: number;
}) {
  const layout = computeBarChartLayout(items, { xLabelStep });
  const nonZeroOrTrx = items.filter(
    (item) =>
      item.transactionCount > 0 ||
      !new Decimal(item.revenue).isZero() ||
      !new Decimal(item.grossProfit).isZero(),
  );

  return (
    <section className="rounded-xl border border-line bg-paper p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-serif font-medium text-primary">{title}</h2>
          <p className="mt-0.5 text-xs text-muted">{subtitle}</p>
        </div>
        <div className="flex items-center gap-4 text-xs font-semibold text-soft">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-3 w-3 rounded-sm bg-primary"
              aria-hidden="true"
            />
            Pendapatan
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-3 w-3 rounded-sm bg-egg"
              aria-hidden="true"
            />
            Laba kotor
          </span>
        </div>
      </div>

      {!layout.hasData ? (
        <div className="mt-4 rounded-md border border-dashed border-edge bg-cream px-4 py-10 text-center text-sm font-medium text-muted">
          Belum ada penjualan pada periode ini
        </div>
      ) : (
        <>
          {!layout.hasNonZeroValues ? (
            <p className="mt-3 rounded-md border border-dashed border-edge bg-cream px-3.5 py-2 text-center text-xs font-medium text-muted">
              Belum ada penjualan pada periode ini
            </p>
          ) : null}

          <div className="mt-4 w-full">
            <svg
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              role="img"
              aria-label={`${title}: ${subtitle}`}
              className="block h-auto w-full"
            >
              <title>{title}</title>

              {layout.yTicks.map((tick) => (
                <g key={tick.value}>
                  <line
                    x1={layout.plotLeft}
                    x2={layout.plotRight}
                    y1={tick.y}
                    y2={tick.y}
                    stroke={tick.value === 0 ? "var(--color-accent)" : "var(--color-line)"}
                    strokeWidth={tick.value === 0 ? 1.5 : 1}
                    strokeDasharray={tick.value === 0 ? undefined : "3 3"}
                  />
                  <text
                    x={layout.plotLeft - 8}
                    y={tick.y + 4}
                    textAnchor="end"
                    fontSize="11"
                    fill="var(--color-muted)"
                  >
                    {tick.label}
                  </text>
                </g>
              ))}

              {layout.groups.map((group) => {
                const revFormatted = formatRupiah(group.revenueBar.value);
                const profFormatted = formatRupiah(group.profitBar.value);
                const profColor =
                  group.profitBar.value < 0 ? "var(--color-danger)" : "var(--color-egg)";

                return (
                  <g key={group.key}>
                    {group.revenueBar.height > 0 ? (
                      <rect
                        x={group.revenueBar.x}
                        y={group.revenueBar.y}
                        width={group.revenueBar.width}
                        height={group.revenueBar.height}
                        rx={2}
                        fill="var(--color-primary)"
                      >
                        <title>{`${group.label} — Pendapatan: ${revFormatted}`}</title>
                      </rect>
                    ) : null}
                    {group.profitBar.height > 0 ? (
                      <rect
                        x={group.profitBar.x}
                        y={group.profitBar.y}
                        width={group.profitBar.width}
                        height={group.profitBar.height}
                        rx={2}
                        fill={profColor}
                      >
                        <title>{`${group.label} — Laba kotor: ${profFormatted}`}</title>
                      </rect>
                    ) : null}

                    {group.showXLabel ? (
                      <text
                        x={group.xLabelX}
                        y={layout.plotBottom + 18}
                        textAnchor="middle"
                        fontSize="11"
                        fill="var(--color-soft)"
                      >
                        {group.label}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="mt-3 rounded-md border border-line bg-tint/50 px-3.5 py-2.5">
            <p className="text-xs font-semibold text-primary">
              Tabel ringkas ({nonZeroOrTrx.length} berisi transaksi)
            </p>
            {nonZeroOrTrx.length === 0 ? (
              <p className="mt-1.5 text-xs text-muted">
                Belum ada penjualan pada periode ini.
              </p>
            ) : (
              <div className="mt-2 max-h-56 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-line text-muted">
                    <tr>
                      <th className="py-1.5 pr-2">{periodColumnLabel}</th>
                      <th className="py-1.5 px-1.5 text-right">Trx</th>
                      <th className="py-1.5 px-1.5 text-right">Kg</th>
                      <th className="py-1.5 px-1.5 text-right">Pendapatan</th>
                      <th className="py-1.5 pl-1.5 text-right">Laba kotor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {nonZeroOrTrx.map((item) => (
                      <tr key={item.key}>
                        <td className="py-1.5 pr-2 font-medium text-ink">
                          {item.label}
                        </td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums text-soft">
                          {item.transactionCount}
                        </td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums text-soft">
                          {formatKgValue(item.totalQtyKg)}
                        </td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums font-medium text-ink">
                          {formatRupiah(item.revenue)}
                        </td>
                        <td
                          className={`py-1.5 pl-1.5 text-right tabular-nums font-semibold ${
                            new Decimal(item.grossProfit).isNegative()
                              ? "text-danger"
                              : "text-success"
                          }`}
                        >
                          {formatRupiah(item.grossProfit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}

export function AdminReportCharts({
  charts,
}: {
  charts: SalesReportChartsDto;
}) {
  const dailySubtitle = charts.daily.followsSelectedPeriod
    ? `Mengikuti periode terpilih (${charts.daily.fromYmd} s.d. ${charts.daily.toYmd}, WIB)`
    : `30 hari terakhir (${charts.daily.fromYmd} s.d. ${charts.daily.toYmd}, WIB)`;

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2 print:hidden">
      <SalesBarChartCard
        title="Grafik Harian"
        subtitle={dailySubtitle}
        periodColumnLabel="Tanggal"
        items={charts.daily.items}
        xLabelStep={charts.daily.items.length > 14 ? 5 : 1}
      />

      <SalesBarChartCard
        title="Grafik Bulanan (12 Bulan Terakhir)"
        subtitle={`${charts.monthly.fromYm} s.d. ${charts.monthly.toYm} (WIB)`}
        periodColumnLabel="Bulan"
        items={charts.monthly.items}
        xLabelStep={1}
      />

      <SalesBarChartCard
        title="Grafik Mingguan (12 Minggu Terakhir)"
        subtitle="Tiap minggu dimulai hari Senin (WIB)"
        periodColumnLabel="Minggu mulai"
        items={charts.weekly.items}
        xLabelStep={1}
      />

      <SalesBarChartCard
        title="Grafik Tahunan"
        subtitle={`${charts.yearly.fromYear} s.d. ${charts.yearly.toYear} (WIB)`}
        periodColumnLabel="Tahun"
        items={charts.yearly.items}
        xLabelStep={1}
      />
    </div>
  );
}
