import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL wajib diisi."),
  DIRECT_URL: z.string().min(1).optional(),
  SESSION_SECRET: z.string().min(16, "SESSION_SECRET minimal 16 karakter."),
  SESSION_TTL_MINUTES: z.coerce.number().positive().default(60),
});

const seedEnvSchema = z.object({
  SEED_ADMIN_PASSWORD: z.string().min(8, "SEED_ADMIN_PASSWORD minimal 8 karakter."),
  SEED_CASHIER_PASSWORD: z.string().min(8, "SEED_CASHIER_PASSWORD minimal 8 karakter."),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;
export type SeedEnv = z.infer<typeof seedEnvSchema>;

let cachedServerEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedServerEnv) return cachedServerEnv;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Konfigurasi lingkungan server tidak valid: ${missing}`);
  }
  cachedServerEnv = parsed.data;
  return cachedServerEnv;
}

/** Opsional: tanpa token, notifikasi WhatsApp tidak dikirim. */
export function getFonnteToken(): string | null {
  return process.env.FONNTE_TOKEN?.trim() || null;
}

export function getSeedEnv(): SeedEnv {
  const parsed = seedEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Konfigurasi kata sandi seed tidak valid: ${missing}`);
  }
  return parsed.data;
}
