import { SEED_PRODUCT_NAMES } from "./seed-data";

export const DEMO_RESET_DELETE_ORDER = [
  "order_status_history",
  "payments",
  "online_orders",
  "transaction_items",
  "transactions",
  "stock_movements",
  "daily_counters",
] as const;

export type DemoResetTable = (typeof DEMO_RESET_DELETE_ORDER)[number];

export function buildDemoResetDeleteOrder(): DemoResetTable[] {
  return [...DEMO_RESET_DELETE_ORDER];
}

export const TEST_PRODUCT_PREFIXES = ["UJI-", "ZZ-TEST-"] as const;

export function isTestProductName(name: string): boolean {
  return TEST_PRODUCT_PREFIXES.some((prefix) => name.startsWith(prefix));
}

export function isSeedProductName(name: string): boolean {
  return (SEED_PRODUCT_NAMES as readonly string[]).includes(name);
}

function normalizeHostname(value: string): string {
  let normalized = value.trim().toLowerCase();
  if (normalized.startsWith("[") && normalized.endsWith("]")) {
    normalized = normalized.slice(1, -1);
  }
  if (normalized.endsWith(".")) {
    normalized = normalized.slice(0, -1);
  }
  return normalized;
}

export function parseDatabaseHostname(databaseUrl: string): string {
  if (typeof databaseUrl !== "string" || databaseUrl.trim().length === 0) {
    throw new Error("Konfigurasi database tidak valid.");
  }

  let parsed: URL;
  try {
    parsed = new URL(databaseUrl.trim());
  } catch {
    throw new Error("Konfigurasi database tidak valid.");
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("Konfigurasi database tidak valid.");
  }

  const hostname = normalizeHostname(parsed.hostname);
  if (!hostname) {
    throw new Error("Konfigurasi database tidak valid.");
  }
  return hostname;
}

export function isHostConfirmationValid(
  input: string,
  expectedHostname: string,
): boolean {
  if (typeof input !== "string" || typeof expectedHostname !== "string") {
    return false;
  }
  const expected = normalizeHostname(expectedHostname);
  if (!expected) {
    return false;
  }
  return normalizeHostname(input) === expected;
}

export type DemoResetOptions = {
  deleteTestProducts: boolean;
  withExamples: boolean;
  help: boolean;
};

export type ParseDemoResetArgsResult =
  | { ok: true; options: DemoResetOptions }
  | { ok: false; message: string };

export function parseDemoResetArgs(
  args: readonly string[],
): ParseDemoResetArgsResult {
  const options: DemoResetOptions = {
    deleteTestProducts: false,
    withExamples: false,
    help: false,
  };

  for (const arg of args) {
    if (arg === "--hapus-produk-uji") {
      options.deleteTestProducts = true;
    } else if (arg === "--contoh") {
      options.withExamples = true;
    } else if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else {
      return {
        ok: false,
        message:
          "Opsi tidak dikenal. Gunakan --help untuk melihat cara penggunaan.",
      };
    }
  }

  return { ok: true, options };
}
