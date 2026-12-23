import { Suspense } from "react";
import { AdminForbidden } from "@/components/admin-forbidden";
import { AdminPasswordForm } from "@/components/admin-password-form";
import { StaffPageHeader } from "@/components/staff-page-header";
import { listRecentAuditLogs } from "@/lib/audit";
import { requirePageRole } from "@/lib/dal";
import { formatDateTimeJakarta } from "@/lib/format";
import { listStaffAccounts } from "@/lib/staff";

async function StaffAccountsContent() {
  const access = await requirePageRole(["admin"]);
  if (!access.authorized) {
    return <AdminForbidden />;
  }

  const [accounts, logs] = await Promise.all([
    listStaffAccounts(),
    listRecentAuditLogs(),
  ]);
  const editable = accounts.filter(
    (account) => account.role === "cashier" || account.id === access.user.id,
  );

  return (
    <main className="flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
      <StaffPageHeader
        eyebrow="Admin toko"
        title="Akun Staf"
        description="Ganti kata sandi dan lihat catatan tindakan penting."
      />

      <div className="grid items-start gap-5 lg:grid-cols-2">
        {editable.map((account) => (
          <AdminPasswordForm
            key={account.id}
            account={account}
            isSelf={account.id === access.user.id}
          />
        ))}
      </div>

      <section className="rounded-xl border border-line bg-paper p-5">
        <h2 className="font-serif text-lg font-medium text-primary">
          Catatan Aktivitas
        </h2>
        {logs.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Belum ada catatan.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line text-sm">
            {logs.map((log) => (
              <li key={log.id} className="flex flex-wrap justify-between gap-x-4 py-2.5">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">{log.label}</p>
                  {log.subject ? (
                    <p className="break-words text-muted">{log.subject}</p>
                  ) : null}
                </div>
                <p className="text-xs text-muted">
                  {log.actorName} · {formatDateTimeJakarta(log.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

export default function StaffAccountsPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center px-6 py-10 text-sm text-muted">
          Memuat akun staf...
        </main>
      }
    >
      <StaffAccountsContent />
    </Suspense>
  );
}
