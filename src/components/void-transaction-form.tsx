"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export function VoidTransactionForm({ trxNo }: { trxNo: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/v1/admin/transactions/${encodeURIComponent(trxNo)}/void`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason }),
        },
      );
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setError(data?.error?.message ?? "Transaksi gagal dibatalkan.");
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mx-auto rounded-md border border-danger-line bg-white px-4 py-2 text-sm font-semibold text-danger hover:bg-danger-soft print:hidden"
      >
        Batalkan Transaksi
      </button>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto w-full max-w-md rounded-xl border border-danger-line bg-paper p-5 text-sm print:hidden"
    >
      <label htmlFor="voidReason" className="font-semibold text-primary">
        Alasan pembatalan
      </label>
      <p className="mt-1 text-muted">
        Stok dikembalikan dan transaksi keluar dari laporan. Tidak bisa diurungkan.
      </p>
      <input
        id="voidReason"
        type="text"
        required
        minLength={3}
        maxLength={300}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        placeholder="Contoh: salah input jumlah"
        className="mt-2 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-ink focus:border-primary focus:outline-none"
      />
      {error ? (
        <p role="alert" className="mt-2 text-danger">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex gap-2">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-danger px-4 py-2 font-semibold text-white disabled:opacity-60"
        >
          {submitting ? "Membatalkan..." : "Batalkan Transaksi"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-md border border-edge bg-white px-4 py-2 font-semibold text-primary hover:bg-sage"
        >
          Tidak jadi
        </button>
      </div>
    </form>
  );
}
