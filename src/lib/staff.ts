import { z } from "zod";
import { writeAudit } from "./audit";
import { hashPassword, isStaffRole, type StaffRole, verifyPassword } from "./auth";
import { prisma } from "./db";

const MIN_PASSWORD_LENGTH = 8;
// bcrypt hanya memakai 72 byte pertama
const MAX_PASSWORD_BYTES = 72;

export const changePasswordSchema = z.object({
  userId: z.uuid("Akun tidak valid."),
  currentPassword: z.string().optional(),
  newPassword: z
    .string({ message: "Kata sandi baru wajib diisi." })
    .min(MIN_PASSWORD_LENGTH, `Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter.`)
    .refine((value) => Buffer.byteLength(value, "utf8") <= MAX_PASSWORD_BYTES, {
      message: "Kata sandi baru terlalu panjang.",
    }),
});

export type StaffAccountDto = {
  id: string;
  name: string;
  username: string;
  role: StaffRole;
  isLocked: boolean;
};

export async function listStaffAccounts(): Promise<StaffAccountDto[]> {
  const rows = await prisma.$queryRaw<
    { id: string; name: string; username: string; role: string; is_locked: boolean }[]
  >`
    SELECT id::text AS id, name, username, role,
           COALESCE(locked_until > now(), FALSE) AS is_locked
    FROM users WHERE is_active
    ORDER BY role ASC, username ASC
  `;
  return rows.flatMap((row) =>
    isStaffRole(row.role)
      ? [
          {
            id: row.id,
            name: row.name,
            username: row.username,
            role: row.role,
            isLocked: row.is_locked,
          },
        ]
      : [],
  );
}

export type ChangePasswordResult =
  | { kind: "ok" }
  | { kind: "not_found"; message: string }
  | { kind: "forbidden"; message: string }
  | { kind: "wrong_password"; message: string };

/** Admin boleh mengganti kata sandi sendiri dan kata sandi kasir, bukan admin lain. */
export async function changeStaffPassword(params: {
  actorUserId: string;
  targetUserId: string;
  currentPassword?: string;
  newPassword: string;
}): Promise<ChangePasswordResult> {
  const target = await prisma.users.findUnique({
    where: { id: params.targetUserId },
    select: { id: true, username: true, role: true, password_hash: true, is_active: true },
  });
  if (!target || !target.is_active) {
    return { kind: "not_found", message: "Akun tidak ditemukan." };
  }

  if (target.id === params.actorUserId) {
    const valid = await verifyPassword(
      params.currentPassword ?? "",
      target.password_hash,
    );
    if (!valid) {
      return { kind: "wrong_password", message: "Kata sandi sekarang salah." };
    }
  } else if (target.role !== "cashier") {
    return {
      kind: "forbidden",
      message: "Kata sandi admin lain hanya bisa diganti oleh pemiliknya.",
    };
  }

  const passwordHash = await hashPassword(params.newPassword);
  await prisma.$transaction(async (tx) => {
    await tx.users.update({
      where: { id: target.id },
      data: {
        password_hash: passwordHash,
        failed_login_count: 0,
        locked_until: null,
      },
    });
    await writeAudit(tx, {
      action: "user.password_change",
      userId: params.actorUserId,
      entity: "users",
      entityId: target.id,
      subject: `Akun ${target.username}`,
    });
  });
  return { kind: "ok" };
}
