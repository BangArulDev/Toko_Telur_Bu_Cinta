import Decimal from "decimal.js";

export const MIN_ONLINE_QTY_KG = "0.25";
export const ONLINE_QTY_STEP_KG = "0.25";
export const MAX_ONLINE_LINE_QTY_KG = "20.00";
export const MAX_ONLINE_ORDER_QTY_KG = "50.00";
export const MAX_ONLINE_CART_ITEMS = 50;
export const MAX_PENDING_ORDERS_PER_PHONE = 3;
export const MAX_ORDERS_PER_PHONE_PER_HOUR = 5;

export const ONLINE_CART_STORAGE_KEY = "toko_bu_cinta_cart_v1";
export const LAST_ONLINE_ORDER_STORAGE_KEY = "toko_bu_cinta_last_order_v1";

const MIN_QTY_DEC = new Decimal(MIN_ONLINE_QTY_KG);
const STEP_QTY_DEC = new Decimal(ONLINE_QTY_STEP_KG);
const MAX_LINE_QTY_DEC = new Decimal(MAX_ONLINE_LINE_QTY_KG);

export type PublicProductDto = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  pricePerKg: string;
  qtyKg: string;
  isLowStock: boolean;
  photoUrl: string | null;
};

export type OnlineCartItem = {
  productId: string;
  name: string;
  pricePerKg: string;
  qtyKg: string;
  photoUrl: string | null;
};

export type BankAccountInfo = {
  bank: string;
  accountNo: string;
  accountName: string;
};

export type OnlineOrderSummaryItemDto = {
  productId: string;
  productName: string;
  qtyKg: string;
  unitPrice: string;
  lineTotal: string;
};

export type OnlineOrderReceiptDto = {
  id: string;
  orderNo: string;
  status: string;
  paymentMethod: "cod" | "bank_transfer";
  customerName: string;
  customerPhone: string;
  shipAddress: string;
  customerNote: string | null;
  subtotal: string;
  shippingFee: string;
  total: string;
  totalQtyKg: string;
  payBefore: string;
  createdAt: string;
  items: OnlineOrderSummaryItemDto[];
  bankAccount: BankAccountInfo;
};

function normalizeQtyText(value: unknown): string {
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value.trim();
  return "";
}

export function parseOnlineQtyKg(value: unknown): string | null {
  const text = normalizeQtyText(value).replace(",", ".");
  if (!text || !/^\d+(?:\.\d{1,2})?$/.test(text)) {
    return null;
  }

  let dec: Decimal;
  try {
    dec = new Decimal(text);
  } catch {
    return null;
  }

  if (
    !dec.isFinite() ||
    dec.lessThan(MIN_QTY_DEC) ||
    dec.greaterThan(MAX_LINE_QTY_DEC)
  ) {
    return null;
  }

  if (!dec.modulo(STEP_QTY_DEC).isZero()) {
    return null;
  }

  return dec.toFixed(2);
}

export function stepOnlineQtyKg(currentQtyKg: string, deltaSteps: number): string {
  let current: Decimal;
  try {
    current = new Decimal(currentQtyKg);
  } catch {
    current = MIN_QTY_DEC;
  }

  const next = current.plus(STEP_QTY_DEC.times(deltaSteps));
  if (next.lessThan(MIN_QTY_DEC)) {
    return MIN_QTY_DEC.toFixed(2);
  }
  if (next.greaterThan(MAX_LINE_QTY_DEC)) {
    return MAX_LINE_QTY_DEC.toFixed(2);
  }
  return next.toFixed(2);
}

export function sumOnlineCartQtyKg(items: Array<{ qtyKg: string }>): Decimal {
  return items.reduce(
    (acc, item) => acc.plus(new Decimal(item.qtyKg || "0")),
    new Decimal("0.00"),
  );
}
