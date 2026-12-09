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
    <section className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#4A2E1B]">{title}</h2>
          <p className="mt-0.5 text-xs text-[#7A5436]">{subtitle}</p>
        </div>
        <div className="flex items-center gap-4 text-xs font-semibold text-[#5C3D26]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-3 w-3 rounded-sm bg-[#4A2E1B]"
              aria-hidden="true"
            />
            Pendapatan
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-3 w-3 rounded-sm bg-[#285A24]"
              aria-hidden="true"
            />
            Laba kotor
          </span>
        </div>
      </div>

      {!layout.hasData ? (
        <div className="mt-4 rounded-xl border border-dashed border-[#D9C3A3] bg-[#FBF5EC] px-4 py-10 text-center text-sm font-medium text-[#6B4A31]">
          Belum ada penjualan pada periode ini
        </div>
      ) : (
        <>
          {!layout.hasNonZeroValues ? (
            <p className="mt-3 rounded-xl border border-dashed border-[#D9C3A3] bg-[#FBF5EC] px-3.5 py-2 text-center text-xs font-medium text-[#6B4A31]">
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
                    stroke={tick.value === 0 ? "#8B6A4E" : "#EFE3D0"}
                    strokeWidth={tick.value === 0 ? 1.5 : 1}
                    strokeDasharray={tick.value === 0 ? undefined : "3 3"}
                  />
                  <text
                    x={layout.plotLeft - 8}
                    y={tick.y + 4}
                    textAnchor="end"
                    fontSize="11"
                    fill="#6B4A31"
                  >
                    {tick.label}
                  </text>
                </g>
              ))}

              {layout.groups.map((group) => {
                const revFormatted = formatRupiah(group.revenueBar.value);
                const profFormatted = formatRupiah(group.profitBar.value);
                const profColor =
                  group.profitBar.value < 0 ? "#9E2A2B" : "#285A24";

                return (
                  <g key={group.key}>
                    {group.revenueBar.height > 0 ? (
                      <rect
                        x={group.revenueBar.x}
                        y={group.revenueBar.y}
                        width={group.revenueBar.width}
                        height={group.revenueBar.height}
                        rx={2}
                        fill="#4A2E1B"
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
                        fill="#5C3D26"
                      >
                        {group.label}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="mt-3 rounded-xl border border-[#EFE3D0] bg-[#FAF2E6]/50 px-3.5 py-2.5">
            <p className="text-xs font-semibold text-[#4A2E1B]">
              Tabel ringkas ({nonZeroOrTrx.length} berisi transaksi)
            </p>
            {nonZeroOrTrx.length === 0 ? (
              <p className="mt-1.5 text-xs text-[#7A5436]">
                Belum ada penjualan pada periode ini.
              </p>
            ) : (
              <div className="mt-2 max-h-56 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E5D5BE] text-[#6B4A31]">
                    <tr>
                      <th className="py-1.5 pr-2">{periodColumnLabel}</th>
                      <th className="py-1.5 px-1.5 text-right">Trx</th>
                      <th className="py-1.5 px-1.5 text-right">Kg</th>
                      <th className="py-1.5 px-1.5 text-right">Pendapatan</th>
                      <th className="py-1.5 pl-1.5 text-right">Laba kotor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE3D0]">
                    {nonZeroOrTrx.map((item) => (
                      <tr key={item.key}>
                        <td className="py-1.5 pr-2 font-medium text-[#3B2415]">
                          {item.label}
                        </td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums text-[#5C3D26]">
                          {item.transactionCount}
                        </td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums text-[#5C3D26]">
                          {formatKgValue(item.totalQtyKg)}
                        </td>
                        <td className="py-1.5 px-1.5 text-right tabular-nums font-medium text-[#3B2415]">
                          {formatRupiah(item.revenue)}
                        </td>
                        <td
                          className={`py-1.5 pl-1.5 text-right tabular-nums font-semibold ${
                            new Decimal(item.grossProfit).isNegative()
                              ? "text-[#9E2A2B]"
                              : "text-[#285A24]"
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
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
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
    </div>
  );
}
