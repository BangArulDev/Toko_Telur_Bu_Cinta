"use client";

import { useState, type FormEvent } from "react";
import { type AdminStoreSettingsDto } from "@/lib/admin-settings";

export function AdminSettingsForm({
  initialSettings,
}: {
  initialSettings: AdminStoreSettingsDto;
}) {
  const [storeName, setStoreName] = useState(initialSettings.storeName);
  const [storeAddress, setStoreAddress] = useState(initialSettings.storeAddress);
  const [storePhone, setStorePhone] = useState(initialSettings.storePhone);
  const [bankName, setBankName] = useState(initialSettings.bankName);
  const [bankAccountNo, setBankAccountNo] = useState(
    initialSettings.bankAccountNo,
  );
  const [bankAccountName, setBankAccountName] = useState(
    initialSettings.bankAccountName,
  );
  const [codEnabled, setCodEnabled] = useState(initialSettings.codEnabled);
  const [bankTransferEnabled, setBankTransferEnabled] = useState(
    initialSettings.bankTransferEnabled,
  );
  const [lowStockThresholdKg, setLowStockThresholdKg] = useState(
    initialSettings.lowStockThresholdKg.replace(".", ","),
  );

  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setNotice(null);
    setFieldErrors({});
    setSubmitting(true);

    try {
      const response = await fetch("/api/v1/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeName,
          storeAddress,
          storePhone,
          bankName,
          bankAccountNo,
          bankAccountName,
          codEnabled,
          bankTransferEnabled,
          lowStockThresholdKg,
        }),
      });

      const data = (await response.json().catch(() => null)) as {
        settings?: AdminStoreSettingsDto;
        error?: { message?: string; fieldErrors?: Record<string, string> };
      } | null;

      if (!response.ok || !data?.settings) {
        setFieldErrors(data?.error?.fieldErrors ?? {});
        setNotice({
          kind: "error",
          text:
            data?.error?.message ??
            "Gagal menyimpan pengaturan toko. Periksa kembali isian.",
        });
        return;
      }

      setStoreName(data.settings.storeName);
      setStoreAddress(data.settings.storeAddress);
      setStorePhone(data.settings.storePhone);
      setBankName(data.settings.bankName);
      setBankAccountNo(data.settings.bankAccountNo);
      setBankAccountName(data.settings.bankAccountName);
      setCodEnabled(data.settings.codEnabled);
      setBankTransferEnabled(data.settings.bankTransferEnabled);
      setLowStockThresholdKg(
        data.settings.lowStockThresholdKg.replace(".", ","),
      );
      setNotice({
        kind: "ok",
        text: "Pengaturan toko berhasil disimpan.",
      });
    } catch {
      setNotice({
        kind: "error",
        text: "Tidak dapat terhubung ke server saat menyimpan pengaturan.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-6 rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-6 shadow-sm"
    >
      {notice ? (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm ${
            notice.kind === "error"
              ? "border-[#D98276] bg-[#FDF1EF] text-[#8F291E]"
              : "border-[#B9D8B4] bg-[#EAF5E8] text-[#285A24]"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      <section className="space-y-4">
        <h2 className="text-lg font-bold text-[#4A2E1B]">Profil Toko</h2>
        <div>
          <label
            htmlFor="storeName"
            className="block text-sm font-semibold text-[#4A2E1B]"
          >
            Nama Toko <span className="text-[#9E2A2B]">*</span>
          </label>
          <input
            id="storeName"
            type="text"
            required
            value={storeName}
            onChange={(event) => setStoreName(event.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[#CBB18D] bg-white px-3.5 py-2.5 text-sm text-[#3B2415] focus:border-[#4A2E1B] focus:outline-none"
          />
          {fieldErrors.storeName ? (
            <p className="mt-1 text-xs text-[#9E2A2B]">
              {fieldErrors.storeName}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="storeAddress"
            className="block text-sm font-semibold text-[#4A2E1B]"
          >
            Alamat Toko
          </label>
          <textarea
            id="storeAddress"
            rows={2}
            value={storeAddress}
            onChange={(event) => setStoreAddress(event.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[#CBB18D] bg-white px-3.5 py-2.5 text-sm text-[#3B2415] focus:border-[#4A2E1B] focus:outline-none"
          />
          {fieldErrors.storeAddress ? (
            <p className="mt-1 text-xs text-[#9E2A2B]">
              {fieldErrors.storeAddress}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="storePhone"
            className="block text-sm font-semibold text-[#4A2E1B]"
          >
            Telepon Toko
          </label>
          <input
            id="storePhone"
            type="text"
            value={storePhone}
            onChange={(event) => setStorePhone(event.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[#CBB18D] bg-white px-3.5 py-2.5 text-sm text-[#3B2415] focus:border-[#4A2E1B] focus:outline-none"
          />
          {fieldErrors.storePhone ? (
            <p className="mt-1 text-xs text-[#9E2A2B]">
              {fieldErrors.storePhone}
            </p>
          ) : null}
        </div>
      </section>

      <fieldset className="space-y-3 border-t border-[#E5D5BE] pt-5">
        <legend className="contents text-lg font-bold text-[#4A2E1B]">
          Metode Pembayaran
        </legend>
        <p className="text-sm text-[#6B4A31]">
          Metode yang dimatikan tidak tampil saat pembeli memesan. Pesanan yang
          sudah masuk tidak berubah.
        </p>
        <label className="flex items-center gap-3 text-sm font-semibold text-[#4A2E1B]">
          <input
            type="checkbox"
            checked={codEnabled}
            onChange={(event) => setCodEnabled(event.target.checked)}
            className="h-4 w-4 accent-[#4A2E1B]"
          />
          COD (Bayar di Tempat)
        </label>
        <label className="flex items-center gap-3 text-sm font-semibold text-[#4A2E1B]">
          <input
            type="checkbox"
            checked={bankTransferEnabled}
            onChange={(event) => setBankTransferEnabled(event.target.checked)}
            className="h-4 w-4 accent-[#4A2E1B]"
          />
          Transfer Bank (rekening di bawah wajib lengkap)
        </label>
        {fieldErrors.paymentMethods ? (
          <p className="text-xs text-[#9E2A2B]">{fieldErrors.paymentMethods}</p>
        ) : null}
      </fieldset>

      <section className="space-y-4 border-t border-[#E5D5BE] pt-5">
        <h2 className="text-lg font-bold text-[#4A2E1B]">
          Rekening Transfer Bank
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="bankName"
              className="block text-sm font-semibold text-[#4A2E1B]"
            >
              Nama Bank
            </label>
            <input
              id="bankName"
              type="text"
              placeholder="Contoh: BRI"
              value={bankName}
              onChange={(event) => setBankName(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#CBB18D] bg-white px-3.5 py-2.5 text-sm text-[#3B2415] focus:border-[#4A2E1B] focus:outline-none"
            />
            {fieldErrors.bankName ? (
              <p className="mt-1 text-xs text-[#9E2A2B]">
                {fieldErrors.bankName}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="bankAccountNo"
              className="block text-sm font-semibold text-[#4A2E1B]"
            >
              Nomor Rekening
            </label>
            <input
              id="bankAccountNo"
              type="text"
              placeholder="Contoh: 0123-01-000123-50-1"
              value={bankAccountNo}
              onChange={(event) => setBankAccountNo(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#CBB18D] bg-white px-3.5 py-2.5 text-sm text-[#3B2415] focus:border-[#4A2E1B] focus:outline-none"
            />
            {fieldErrors.bankAccountNo ? (
              <p className="mt-1 text-xs text-[#9E2A2B]">
                {fieldErrors.bankAccountNo}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="bankAccountName"
              className="block text-sm font-semibold text-[#4A2E1B]"
            >
              Nama Pemilik Rekening
            </label>
            <input
              id="bankAccountName"
              type="text"
              placeholder="Contoh: Bu Cinta"
              value={bankAccountName}
              onChange={(event) => setBankAccountName(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#CBB18D] bg-white px-3.5 py-2.5 text-sm text-[#3B2415] focus:border-[#4A2E1B] focus:outline-none"
            />
            {fieldErrors.bankAccountName ? (
              <p className="mt-1 text-xs text-[#9E2A2B]">
                {fieldErrors.bankAccountName}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <section className="space-y-3 border-t border-[#E5D5BE] pt-5">
        <h2 className="text-lg font-bold text-[#4A2E1B]">Stok Sedikit</h2>
        <div className="max-w-xs">
          <label
            htmlFor="lowStockThresholdKg"
            className="block text-sm font-semibold text-[#4A2E1B]"
          >
            Ambang Stok Sedikit (kg) <span className="text-[#9E2A2B]">*</span>
          </label>
          <input
            id="lowStockThresholdKg"
            type="text"
            inputMode="decimal"
            required
            value={lowStockThresholdKg}
            onChange={(event) => setLowStockThresholdKg(event.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[#CBB18D] bg-white px-3.5 py-2.5 text-sm text-[#3B2415] focus:border-[#4A2E1B] focus:outline-none"
          />
          {fieldErrors.lowStockThresholdKg ? (
            <p className="mt-1 text-xs text-[#9E2A2B]">
              {fieldErrors.lowStockThresholdKg}
            </p>
          ) : null}
        </div>
      </section>

      <div className="flex justify-end border-t border-[#E5D5BE] pt-4">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-[#4A2E1B] px-6 py-2.5 text-sm font-bold text-[#FFFDF9] transition-colors hover:bg-[#3A2314] disabled:opacity-60"
        >
          {submitting ? "Menyimpan..." : "Simpan Pengaturan"}
        </button>
      </div>
    </form>
  );
}
