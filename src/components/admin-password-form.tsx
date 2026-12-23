"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { StaffAccountDto } from "@/lib/staff";

const INPUT_CLASS =
  "mt-1.5 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-sm text-ink focus:border-primary focus:outline-none";

export function AdminPasswordForm({
  account,
  isSelf,
}: {
  account: StaffAccountDto;
  isSelf: boolean;
}) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const response = await fetch("/api/v1/admin/staff/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: account.id,
          newPassword,
          currentPassword: isSelf ? currentPassword : undefined,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setNotice({
          ok: false,
          text: data?.error?.message ?? "Kata sandi gagal diganti.",
        });
        return;
      }
      if (isSelf) {
        // Semua sesi lama gugur setelah kata sandi sendiri diganti
        router.replace("/login");
        return;
      }
      setNewPassword("");
      setNotice({
        ok: true,
        text: "Kata sandi diganti. Kasir harus masuk lagi dengan kata sandi baru.",
      });
      router.refresh();
    } catch {
      setNotice({ ok: false, text: "Tidak dapat terhubung ke server." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-xl border border-line bg-paper p-5"
    >
      <div>
        <h2 className="font-serif text-lg font-medium text-primary">
          {account.name}
        </h2>
        <p className="text-sm text-muted">
          {account.username} · {account.role === "admin" ? "Admin" : "Kasir"}
          {isSelf ? " (akun Anda)" : ""}
        </p>
        {account.isLocked ? (
          <p className="mt-1 text-sm font-semibold text-danger">
            Terkunci sementara karena salah kata sandi berulang. Mengganti kata
            sandi akan membukanya.
          </p>
        ) : null}
      </div>
      {isSelf ? (
        <label className="text-sm font-semibold text-primary">
          Kata sandi sekarang
          <input
            type="password"
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            className={INPUT_CLASS}
          />
        </label>
      ) : null}
      <label className="text-sm font-semibold text-primary">
        Kata sandi baru (minimal 8 karakter)
        <input
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          className={INPUT_CLASS}
        />
      </label>
      {notice ? (
        <p
          role={notice.ok ? "status" : "alert"}
          className={`text-sm ${notice.ok ? "text-success" : "text-danger"}`}
        >
          {notice.text}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={submitting}
        className="self-start rounded-md bg-primary px-5 py-2.5 text-sm font-bold text-paper transition-colors hover:bg-primary-hover disabled:opacity-60"
      >
        {submitting ? "Menyimpan..." : "Ganti Kata Sandi"}
      </button>
    </form>
  );
}
