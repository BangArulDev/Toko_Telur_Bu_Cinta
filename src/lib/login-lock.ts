import { writeAudit } from "./audit";
import { prisma } from "./db";

export const MAX_FAILED_LOGINS = 5;
export const LOGIN_LOCK_MINUTES = 15;

/** Dihitung dengan jam database agar tidak bergantung pada jam server aplikasi. */
export async function isLoginLocked(userId: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ locked: boolean }[]>`
    SELECT COALESCE(locked_until > now(), FALSE) AS locked
    FROM users WHERE id = CAST(${userId} AS UUID)
  `;
  return rows[0]?.locked ?? false;
}

export async function recordFailedLogin(user: {
  id: string;
  username: string;
}): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // Setelah masa kunci lewat, hitungan mulai lagi dari satu
    const rows = await tx.$queryRaw<{ failed_login_count: number }[]>`
      UPDATE users
      SET failed_login_count = CASE
            WHEN locked_until <= now() THEN 1 ELSE failed_login_count + 1 END,
          locked_until = CASE
            WHEN locked_until <= now() THEN NULL
            WHEN failed_login_count + 1 >= ${MAX_FAILED_LOGINS}
              THEN now() + make_interval(mins => ${LOGIN_LOCK_MINUTES}::int)
            ELSE locked_until END
      WHERE id = CAST(${user.id} AS UUID)
      RETURNING failed_login_count
    `;
    if (rows[0]?.failed_login_count === MAX_FAILED_LOGINS) {
      await writeAudit(tx, {
        action: "login.locked",
        userId: null,
        entity: "users",
        entityId: user.id,
        subject: `Akun ${user.username}`,
      });
    }
  });
}
