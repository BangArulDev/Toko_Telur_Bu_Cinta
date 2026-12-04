import Decimal from "decimal.js";

function groupThousands(integerPart: string): string {
  return integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function formatRupiah(value: Decimal.Value): string {
  const dec = new Decimal(value);
  const rounded = dec.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const isNegative = rounded.isNegative();
  const absDigits = rounded.abs().toFixed(0);
  const formatted = groupThousands(absDigits);
  return isNegative ? `-Rp${formatted}` : `Rp${formatted}`;
}

export function formatRupiahUpToTwoDecimals(value: Decimal.Value): string {
  const dec = new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const isNegative = dec.isNegative();
  const absFixed = dec.abs().toFixed(2);
  const [intPart, fracPart] = absFixed.split(".");
  const grouped = groupThousands(intPart);
  const numberText = fracPart === "00" ? grouped : `${grouped},${fracPart}`;
  return isNegative ? `-Rp${numberText}` : `Rp${numberText}`;
}

export function formatSignedRupiahUpToTwoDecimals(value: Decimal.Value): string {
  const dec = new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const formatted = formatRupiahUpToTwoDecimals(dec);
  return dec.isPositive() ? `+${formatted}` : formatted;
}

export function formatKgValue(value: Decimal.Value, decimals = 2): string {
  const dec = new Decimal(value);
  const fixed = dec.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toFixed(decimals);
  const isNegative = fixed.startsWith("-");
  const unsigned = isNegative ? fixed.slice(1) : fixed;
  const [intPart, fracPart] = unsigned.split(".");
  const grouped = groupThousands(intPart);
  const commaNumber = fracPart !== undefined ? `${grouped},${fracPart}` : grouped;
  return isNegative ? `-${commaNumber}` : commaNumber;
}

export function formatKg(value: Decimal.Value, decimals = 2): string {
  return `${formatKgValue(value, decimals)} kg`;
}

export function formatSignedKg(value: Decimal.Value, decimals = 2): string {
  const dec = new Decimal(value);
  const rounded = dec.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  const formatted = formatKgValue(rounded, decimals);
  return rounded.isPositive() ? `+${formatted} kg` : `${formatted} kg`;
}

const JAKARTA_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const JAKARTA_TIME_FORMATTER = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function formatDateTimeJakarta(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return `${JAKARTA_DATE_TIME_FORMATTER.format(date)} WIB`;
}

export function formatTimeJakarta(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return `${JAKARTA_TIME_FORMATTER.format(date)} WIB`;
}
