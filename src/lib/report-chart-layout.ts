import Decimal from "decimal.js";
import { type SalesChartBucketDto } from "./reports";

export function formatCompactRupiahAxis(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "Rp0";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);

  const formatScaled = (scaled: number, suffix: string) => {
    const rounded = Math.round(scaled * 10) / 10;
    const text = Number.isInteger(rounded)
      ? String(rounded)
      : rounded.toFixed(1).replace(".", ",");
    return `${sign}Rp${text} ${suffix}`;
  };

  if (abs >= 999_950_000) {
    return formatScaled(abs / 1_000_000_000, "M");
  }
  if (abs >= 999_950) {
    return formatScaled(abs / 1_000_000, "jt");
  }
  if (abs >= 1_000) {
    return formatScaled(abs / 1_000, "rb");
  }
  return `${sign}Rp${Math.round(abs)}`;
}

export type BarChartGeometry = {
  hasData: boolean;
  hasNonZeroValues: boolean;
  width: number;
  height: number;
  plotLeft: number;
  plotRight: number;
  plotTop: number;
  plotBottom: number;
  axisMin: number;
  axisMax: number;
  zeroY: number;
  yTicks: Array<{ value: number; y: number; label: string }>;
  groups: Array<{
    key: string;
    label: string;
    showXLabel: boolean;
    xLabelX: number;
    revenueBar: { x: number; y: number; width: number; height: number; value: number };
    profitBar: { x: number; y: number; width: number; height: number; value: number };
  }>;
};

function niceStep(rawStep: number): number {
  if (rawStep <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / pow;
  if (norm <= 1) return pow;
  if (norm <= 2) return 2 * pow;
  if (norm <= 5) return 5 * pow;
  return 10 * pow;
}

export function computeBarChartLayout(
  items: SalesChartBucketDto[],
  options?: { width?: number; height?: number; xLabelStep?: number },
): BarChartGeometry {
  const width = options?.width ?? 720;
  const height = options?.height ?? 260;
  const plotLeft = 68;
  const plotRight = width - 16;
  const plotTop = 18;
  const plotBottom = height - 34;
  const plotWidth = Math.max(10, plotRight - plotLeft);
  const plotHeight = Math.max(10, plotBottom - plotTop);

  if (items.length === 0) {
    return {
      hasData: false,
      hasNonZeroValues: false,
      width,
      height,
      plotLeft,
      plotRight,
      plotTop,
      plotBottom,
      axisMin: 0,
      axisMax: 0,
      zeroY: plotBottom,
      yTicks: [],
      groups: [],
    };
  }

  let minRaw = 0;
  let maxRaw = 0;

  const numericPairs = items.map((item) => {
    const rev = new Decimal(item.revenue).toNumber();
    const prof = new Decimal(item.grossProfit).toNumber();
    if (rev < minRaw) minRaw = rev;
    if (prof < minRaw) minRaw = prof;
    if (rev > maxRaw) maxRaw = rev;
    if (prof > maxRaw) maxRaw = prof;
    return { item, rev, prof };
  });

  const hasNonZeroValues = minRaw !== 0 || maxRaw !== 0;

  // Periode dengan semua nilai nol memakai skala dasar 0 s.d. 100 rb agar garis nol & sumbu tetap tampil
  let axisMin: number;
  let axisMax: number;
  let step: number;

  if (!hasNonZeroValues) {
    axisMin = 0;
    axisMax = 100_000;
    step = 25_000;
  } else {
    const rawSpan = Math.max(1, maxRaw - minRaw);
    step = niceStep(rawSpan / 4);
    axisMax = maxRaw > 0 ? Math.ceil(maxRaw / step) * step : 0;
    axisMin = minRaw < 0 ? Math.floor(minRaw / step) * step : 0;
  }

  const totalSpan = Math.max(1, axisMax - axisMin);

  const valueToY = (val: number) =>
    plotTop + ((axisMax - val) / totalSpan) * plotHeight;
  const zeroY = valueToY(0);

  const yTickValues: number[] = [];
  for (let v = axisMin; v <= axisMax + step * 0.001; v += step) {
    yTickValues.push(Math.round(v));
  }
  if (!yTickValues.includes(0)) {
    yTickValues.push(0);
    yTickValues.sort((a, b) => a - b);
  }

  const yTicks = yTickValues.map((value) => ({
    value,
    y: valueToY(value),
    label: formatCompactRupiahAxis(value),
  }));

  const xLabelStep =
    options?.xLabelStep ?? (items.length > 14 ? 5 : 1);

  const groupSlot = plotWidth / items.length;
  const innerGroupWidth = Math.min(34, Math.max(6, groupSlot * 0.72));
  const barGap = items.length > 20 ? 1 : 2;
  const singleBarWidth = Math.max(2, (innerGroupWidth - barGap) / 2);

  const buildBar = (x: number, val: number) => {
    if (val === 0) {
      return {
        x,
        y: zeroY,
        width: singleBarWidth,
        height: 0,
        value: 0,
      };
    }
    const valY = valueToY(val);
    if (val > 0) {
      return {
        x,
        y: valY,
        width: singleBarWidth,
        height: Math.max(1.5, zeroY - valY),
        value: val,
      };
    }
    return {
      x,
      y: zeroY,
      width: singleBarWidth,
      height: Math.max(1.5, valY - zeroY),
      value: val,
    };
  };

  const groups = numericPairs.map(({ item, rev, prof }, idx) => {
    const centerX = plotLeft + groupSlot * (idx + 0.5);
    const totalBarsW = singleBarWidth * 2 + barGap;
    const startX = centerX - totalBarsW / 2;

    return {
      key: item.key,
      label: item.label,
      showXLabel: idx % xLabelStep === 0,
      xLabelX: centerX,
      revenueBar: buildBar(startX, rev),
      profitBar: buildBar(startX + singleBarWidth + barGap, prof),
    };
  });

  return {
    hasData: true,
    hasNonZeroValues,
    width,
    height,
    plotLeft,
    plotRight,
    plotTop,
    plotBottom,
    axisMin,
    axisMax,
    zeroY,
    yTicks,
    groups,
  };
}
