import Decimal from "decimal.js";

const ZERO_KG = new Decimal("0.00");
const ZERO_RUPIAH = new Decimal("0");

export type PosProductDto = {
  id: string;
  name: string;
  category: string | null;
  pricePerKg: string;
  qtyKg: string;
  photoUrl: string | null;
};

export type PosTransactionSummary = {
  id: string;
  trxNo: string;
  subtotal: string;
  total: string;
  paidAmount: string;
  changeAmount: string;
  totalQtyKg: string;
  soldAt: string;
  itemCount: number;
};

export type PosLineInput = {
  qtyKg: Decimal.Value;
  unitPrice: Decimal.Value;
};

export type PosTotalsCalculation = {
  lineTotals: string[];
  rawSum: string;
  subtotal: string;
  total: string;
  totalQtyKg: string;
  shortfall: string;
  change: string;
};

export function calculatePosTotals(
  lines: PosLineInput[],
  paidAmount?: Decimal.Value,
): PosTotalsCalculation {
  const lineTotals: string[] = [];
  let rawSumDec = ZERO_RUPIAH;
  let totalQtyDec = ZERO_KG;

  for (const line of lines) {
    const qtyDec = new Decimal(line.qtyKg);
    const priceDec = new Decimal(line.unitPrice);
    // line_total eksak (2 desimal), tidak dibulatkan per baris
    const exactLine = qtyDec.times(priceDec).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    lineTotals.push(exactLine.toFixed(2));
    rawSumDec = rawSumDec.plus(exactLine);
    totalQtyDec = totalQtyDec.plus(qtyDec);
  }

  // Pembulatan dilakukan SATU KALI pada total transaksi (setengah ke atas)
  const totalDec = rawSumDec.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  let shortfallDec = ZERO_RUPIAH;
  let changeDec = ZERO_RUPIAH;

  if (paidAmount !== undefined) {
    const paidDec = new Decimal(paidAmount).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    if (paidDec.lessThan(totalDec)) {
      shortfallDec = totalDec.minus(paidDec);
    } else {
      changeDec = paidDec.minus(totalDec);
    }
  }

  return {
    lineTotals,
    rawSum: rawSumDec.toFixed(2),
    subtotal: totalDec.toFixed(0),
    total: totalDec.toFixed(0),
    totalQtyKg: totalQtyDec.toFixed(2),
    shortfall: shortfallDec.toFixed(0),
    change: changeDec.toFixed(0),
  };
}
