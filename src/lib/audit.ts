import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";

/** Penanda kiriman kasir, bukan tindakan staf, sehingga tidak tampil di Catatan Aktivitas. */
export const POS_REQUEST_ACTION = "pos.request";

export type AuditAction =
  | "login.locked"
  | "user.password_change"
  | "transaction.void"
  | "settings.update";

const AUDIT_LABELS: Record<AuditAction, string> = {
  "login.locked": "Akun terkunci karena salah kata sandi berulang",
  "user.password_change": "Kata sandi diganti",
  "transaction.void": "Transaksi kasir dibatalkan",
  "settings.update": "Pengaturan toko diubah",
};

export type AuditLogDto = {
  id: string;
  label: string;
  actorName: string;
  subject: string;
  createdAt: string;
};

/** `subject` adalah keterangan singkat yang tampil ke admin, tanpa data rahasia. */
export async function writeAudit(
  db: Prisma.TransactionClient,
  entry: {
    action: AuditAction;
    userId: string | null;
    entity: string;
    entityId: string;
    subject: string;
  },
): Promise<void> {
  await db.audit_logs.create({
    data: {
      action: entry.action,
      user_id: entry.userId,
      entity: entry.entity,
      entity_id: entry.entityId,
      detail: { subject: entry.subject },
    },
  });
}

export async function listRecentAuditLogs(limit = 30): Promise<AuditLogDto[]> {
  const rows = await prisma.audit_logs.findMany({
    where: { action: { not: POS_REQUEST_ACTION } },
    orderBy: [{ created_at: "desc" }, { id: "desc" }],
    take: limit,
    select: {
      id: true,
      action: true,
      detail: true,
      created_at: true,
      users: { select: { name: true } },
    },
  });
  return rows.map((row) => {
    const detail =
      row.detail && typeof row.detail === "object" && !Array.isArray(row.detail)
        ? row.detail
        : {};
    return {
      id: row.id.toString(),
      label: AUDIT_LABELS[row.action as AuditAction] ?? row.action,
      actorName: row.users?.name ?? "Sistem",
      subject: typeof detail.subject === "string" ? detail.subject : "",
      createdAt: row.created_at.toISOString(),
    };
  });
}
