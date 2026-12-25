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
  const [openingHours, setOpeningHours] = useState(initialSettings.openingHours);
  const [payDeadlineHours, setPayDeadlineHours] = useState(
    String(initialSettings.payDeadlineHours),
  );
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

  const [orderNotificationPhone, setOrderNotificationPhone] = useState(
    initialSettings.orderNotificationPhone,
  );
  const [savedNotificationPhone, setSavedNotificationPhone] = useState(
    initialSettings.orderNotificationPhone,
  );
  const [testing, setTesting] = useState(false);
  const [testNotice, setTestNotice] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  async function sendTestMessage() {
    if (testing) return;
    setTestNotice(null);
    setTesting(true);
    try {
      const response = await fetch("/api/v1/admin/settings/test-notification", {
        method: "POST",
      });
      const data = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setTestNotice(
        response.ok
          ? { kind: "ok", text: "Pesan uji dikirim. Cek WhatsApp admin." }
          : {
              kind: "error",
              text: data?.error?.message ?? "Pesan uji gagal dikirim.",
            },
      );
    } catch {
      setTestNotice({
        kind: "error",
        text: "Tidak dapat terhubung ke server.",
      });
    } finally {
      setTesting(false);
    }
  }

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
          openingHours,
          payDeadlineHours,
          bankName,
          bankAccountNo,
          bankAccountName,
          codEnabled,
          bankTransferEnabled,
          lowStockThresholdKg,
          orderNotificationPhone,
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
      setOpeningHours(data.settings.openingHours);
      setPayDeadlineHours(String(data.settings.payDeadlineHours));
      setBankName(data.settings.bankName);
      setBankAccountNo(data.settings.bankAccountNo);
      setBankAccountName(data.settings.bankAccountName);
      setCodEnabled(data.settings.codEnabled);
      setBankTransferEnabled(data.settings.bankTransferEnabled);
      setLowStockThresholdKg(
        data.settings.lowStockThresholdKg.replace(".", ","),
      );
      setOrderNotificationPhone(data.settings.orderNotificationPhone);
      setSavedNotificationPhone(data.settings.orderNotificationPhone);
      setTestNotice(null);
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
      className="flex flex-col gap-6 rounded-xl border border-line bg-paper p-6"
    >
      {notice ? (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className={`rounded-md border px-4 py-3 text-sm ${
            notice.kind === "error"
              ? "border-danger-line bg-danger-soft text-danger"
              : "border-success-line bg-success-soft text-success"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      <section className="space-y-4">
        <h2 className="text-lg font-serif font-medium text-primary">Profil Toko</h2>
        <div>
          <label
            htmlFor="storeName"
            className="block text-sm font-semibold text-primary"
          >
            Nama Toko <span className="text-danger">*</span>
          </label>
          <input
            id="storeName"
            type="text"
            required
            value={storeName}
            onChange={(event) => setStoreName(event.target.value)}
            className="mt-1.5 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
          />
          {fieldErrors.storeName ? (
            <p className="mt-1 text-xs text-danger">
              {fieldErrors.storeName}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="storeAddress"
            className="block text-sm font-semibold text-primary"
          >
            Alamat Toko
          </label>
          <textarea
            id="storeAddress"
            rows={2}
            value={storeAddress}
            onChange={(event) => setStoreAddress(event.target.value)}
            className="mt-1.5 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
          />
          {fieldErrors.storeAddress ? (
            <p className="mt-1 text-xs text-danger">
              {fieldErrors.storeAddress}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="storePhone"
            className="block text-sm font-semibold text-primary"
          >
            Telepon Toko
          </label>
          <input
            id="storePhone"
            type="text"
            value={storePhone}
            onChange={(event) => setStorePhone(event.target.value)}
            className="mt-1.5 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
          />
          {fieldErrors.storePhone ? (
            <p className="mt-1 text-xs text-danger">
              {fieldErrors.storePhone}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="openingHours"
            className="block text-sm font-semibold text-primary"
          >
            Jam Buka
          </label>
          <input
            id="openingHours"
            type="text"
            placeholder="Contoh: Setiap hari 07.00-17.00"
            value={openingHours}
            onChange={(event) => setOpeningHours(event.target.value)}
            className="mt-1.5 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
          />
          {fieldErrors.openingHours ? (
            <p className="mt-1 text-xs text-danger">
              {fieldErrors.openingHours}
            </p>
          ) : null}
        </div>
      </section>

      <fieldset className="space-y-3 border-t border-line pt-5">
        <legend className="contents font-serif text-lg font-medium text-primary">
          Metode Pembayaran
        </legend>
        <p className="text-sm text-muted">
          Metode yang dimatikan tidak tampil saat pembeli memesan. Pesanan yang
          sudah masuk tidak berubah.
        </p>
        <label className="flex items-center gap-3 text-sm font-semibold text-primary">
          <input
            type="checkbox"
            checked={codEnabled}
            onChange={(event) => setCodEnabled(event.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          COD (Bayar di Tempat)
        </label>
        <label className="flex items-center gap-3 text-sm font-semibold text-primary">
          <input
            type="checkbox"
            checked={bankTransferEnabled}
            onChange={(event) => setBankTransferEnabled(event.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          Transfer Bank (rekening di bawah wajib lengkap)
        </label>
        {fieldErrors.paymentMethods ? (
          <p className="text-xs text-danger">{fieldErrors.paymentMethods}</p>
        ) : null}
        <div className="max-w-xs">
        <div>
          <label
            htmlFor="payDeadlineHours"
            className="block text-sm font-semibold text-primary"
          >
            Batas Waktu Bayar atau Konfirmasi (jam)
          </label>
          <input
            id="payDeadlineHours"
            type="text"
            inputMode="numeric"
            required
            value={payDeadlineHours}
            onChange={(event) => setPayDeadlineHours(event.target.value)}
            className="mt-1.5 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
          />
          {fieldErrors.payDeadlineHours ? (
            <p className="mt-1 text-xs text-danger">
              {fieldErrors.payDeadlineHours}
            </p>
          ) : null}
        </div>
        </div>
        <p className="text-sm text-muted">
          Pesanan yang belum dibayar atau diproses sampai batas ini ditutup
          otomatis dan stoknya kembali. Berlaku untuk pesanan baru.
        </p>
      </fieldset>

      <section className="space-y-4 border-t border-line pt-5">
        <h2 className="text-lg font-serif font-medium text-primary">
          Rekening Transfer Bank
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="bankName"
              className="block text-sm font-semibold text-primary"
            >
              Nama Bank
            </label>
            <input
              id="bankName"
              type="text"
              placeholder="Contoh: BRI"
              value={bankName}
              onChange={(event) => setBankName(event.target.value)}
              className="mt-1.5 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
            />
            {fieldErrors.bankName ? (
              <p className="mt-1 text-xs text-danger">
                {fieldErrors.bankName}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="bankAccountNo"
              className="block text-sm font-semibold text-primary"
            >
              Nomor Rekening
            </label>
            <input
              id="bankAccountNo"
              type="text"
              placeholder="Contoh: 0123-01-000123-50-1"
              value={bankAccountNo}
              onChange={(event) => setBankAccountNo(event.target.value)}
              className="mt-1.5 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
            />
            {fieldErrors.bankAccountNo ? (
              <p className="mt-1 text-xs text-danger">
                {fieldErrors.bankAccountNo}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="bankAccountName"
              className="block text-sm font-semibold text-primary"
            >
              Nama Pemilik Rekening
            </label>
            <input
              id="bankAccountName"
              type="text"
              placeholder="Contoh: Bu Cinta"
              value={bankAccountName}
              onChange={(event) => setBankAccountName(event.target.value)}
              className="mt-1.5 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
            />
            {fieldErrors.bankAccountName ? (
              <p className="mt-1 text-xs text-danger">
                {fieldErrors.bankAccountName}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <section className="space-y-3 border-t border-line pt-5">
        <h2 className="text-lg font-serif font-medium text-primary">Stok Sedikit</h2>
        <div className="max-w-xs">
          <label
            htmlFor="lowStockThresholdKg"
            className="block text-sm font-semibold text-primary"
          >
            Ambang Stok Sedikit (kg) <span className="text-danger">*</span>
          </label>
          <input
            id="lowStockThresholdKg"
            type="text"
            inputMode="decimal"
            required
            value={lowStockThresholdKg}
            onChange={(event) => setLowStockThresholdKg(event.target.value)}
            className="mt-1.5 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
          />
          {fieldErrors.lowStockThresholdKg ? (
            <p className="mt-1 text-xs text-danger">
              {fieldErrors.lowStockThresholdKg}
            </p>
          ) : null}
        </div>
      </section>

      <section className="space-y-3 border-t border-line pt-5">
        <h2 className="text-lg font-serif font-medium text-primary">
          Notifikasi Pesanan
        </h2>
        <p id="orderNotificationHelp" className="text-sm text-muted">
          Setiap pesanan online baru dikabarkan ke nomor ini lewat WhatsApp.
          Kosongkan untuk mematikan. Nomor ini tidak tampil ke pembeli.
        </p>
        <div className="max-w-xs">
          <label
            htmlFor="orderNotificationPhone"
            className="block text-sm font-semibold text-primary"
          >
            Nomor WhatsApp Admin
          </label>
          <input
            id="orderNotificationPhone"
            type="tel"
            placeholder="Contoh: 08123456789"
            aria-describedby="orderNotificationHelp"
            value={orderNotificationPhone}
            onChange={(event) => setOrderNotificationPhone(event.target.value)}
            className="mt-1.5 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-sm text-ink focus:border-primary focus:outline-none"
          />
          {fieldErrors.orderNotificationPhone ? (
            <p className="mt-1 text-xs text-danger">
              {fieldErrors.orderNotificationPhone}
            </p>
          ) : null}
        </div>
        {savedNotificationPhone ? (
          <button
            type="button"
            onClick={sendTestMessage}
            disabled={
              testing || orderNotificationPhone !== savedNotificationPhone
            }
            className="rounded-md border border-edge px-4 py-2.5 text-sm font-semibold text-primary disabled:opacity-60"
          >
            {testing ? "Mengirim..." : "Kirim Pesan Uji"}
          </button>
        ) : null}
        {testNotice ? (
          <p
            role={testNotice.kind === "error" ? "alert" : "status"}
            className={`text-sm ${
              testNotice.kind === "error" ? "text-danger" : "text-success"
            }`}
          >
            {testNotice.text}
          </p>
        ) : null}
      </section>

      <div className="flex justify-end border-t border-line pt-4">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-primary px-6 py-2.5 text-sm font-bold text-paper transition-colors hover:bg-primary-hover disabled:opacity-60"
        >
          {submitting ? "Menyimpan..." : "Simpan Pengaturan"}
        </button>
      </div>
    </form>
  );
}
