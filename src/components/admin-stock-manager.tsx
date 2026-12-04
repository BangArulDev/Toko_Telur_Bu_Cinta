"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  formatDateTimeJakarta,
  formatKg,
  formatSignedKg,
} from "@/lib/format";
import type { AdminStockDto, StockMovementDto } from "@/lib/stocks";
import {
  adjustmentSchema,
  DEFAULT_SET_STOCK_REASON,
  restockSchema,
  setStockSchema,
} from "@/lib/validation/stock";

type ModalState =
  | { kind: "restock"; product: AdminStockDto }
  | { kind: "adjust"; product: AdminStockDto }
  | { kind: "set"; product: AdminStockDto }
  | null;

type HistoryState = {
  product: AdminStockDto;
  items: StockMovementDto[];
  loading: boolean;
  error: string;
} | null;

function formatMovementTypeLabel(movement: StockMovementDto): string {
  if (movement.type === "restock") {
    return movement.refType === "initial_stock" ? "Stok awal" : "Restok";
  }
  if (movement.type === "adjustment") return "Koreksi";
  if (movement.type === "pos_sale") return "Penjualan kasir";
  if (movement.type === "online_order") return "Pesanan online";
  if (movement.type === "release") return "Pelepasan stok";
  if (movement.type === "void") return "Pembatalan";
  return movement.type;
}

export function AdminStockManager({
  initialStocks,
  globalThresholdKg,
}: {
  initialStocks: AdminStockDto[];
  globalThresholdKg: string;
}) {
  const [stocks, setStocks] = useState<AdminStockDto[]>(initialStocks);
  const [searchQuery, setSearchQuery] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const lastFetchedFilterRef = useRef<{ q: string; lowOnly: boolean }>({
    q: "",
    lowOnly: false,
  });
  const listAbortRef = useRef<AbortController | null>(null);

  const [modalState, setModalState] = useState<ModalState>(null);
  const [amountInput, setAmountInput] = useState("");
  const [reasonInput, setReasonInput] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [historyState, setHistoryState] = useState<HistoryState>(null);
  const historyAbortRef = useRef<AbortController | null>(null);

  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(
    null,
  );

  const fetchStocks = useCallback(async (q: string, onlyLow: boolean) => {
    listAbortRef.current?.abort();
    const controller = new AbortController();
    listAbortRef.current = controller;

    lastFetchedFilterRef.current = { q, lowOnly: onlyLow };
    setLoadingList(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (onlyLow) params.set("lowOnly", "true");
      const response = await fetch(`/api/v1/stocks?${params.toString()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setNotice({
          type: "err",
          text: data?.error?.message ?? "Gagal memuat daftar stok.",
        });
        return;
      }
      setStocks(Array.isArray(data?.items) ? data.items : []);
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError")
      ) {
        return;
      }
      setNotice({ type: "err", text: "Gagal terhubung ke server." });
    } finally {
      if (listAbortRef.current === controller) {
        setLoadingList(false);
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      listAbortRef.current?.abort();
      historyAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (
      lastFetchedFilterRef.current.q === searchQuery &&
      lastFetchedFilterRef.current.lowOnly === lowOnly
    ) {
      return;
    }
    const timer = setTimeout(() => {
      void fetchStocks(searchQuery, lowOnly);
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchStocks, searchQuery, lowOnly]);

  function openMutationModal(
    kind: "restock" | "adjust" | "set",
    product: AdminStockDto,
  ) {
    setModalState({ kind, product });
    setAmountInput("");
    setReasonInput("");
    setFieldErrors({});
    setFormError("");
  }

  function closeMutationModal() {
    if (submitting) return;
    setModalState(null);
    setFieldErrors({});
    setFormError("");
  }

  async function handleSubmitMutation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modalState || submitting) return;

    setFieldErrors({});
    setFormError("");

    const kind = modalState.kind;
    const payload =
      kind === "restock"
        ? { amountKg: amountInput, reason: reasonInput }
        : kind === "adjust"
          ? { deltaKg: amountInput, reason: reasonInput }
          : { targetQtyKg: amountInput, reason: reasonInput };

    const parsed =
      kind === "restock"
        ? restockSchema.safeParse(payload)
        : kind === "adjust"
          ? adjustmentSchema.safeParse(payload)
          : setStockSchema.safeParse(payload);

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.map(String).join(".") || "_form";
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      setFormError(
        parsed.error.issues[0]?.message ?? "Periksa kembali isian formulir.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const endpoint =
        kind === "restock" ? "restock" : kind === "adjust" ? "adjust" : "set";
      const response = await fetch(
        `/api/v1/stocks/${modalState.product.productId}/${endpoint}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        if (data?.error?.fieldErrors) {
          setFieldErrors(data.error.fieldErrors);
        }
        setFormError(data?.error?.message ?? "Gagal memperbarui stok.");
        return;
      }

      const updatedItem = data?.item as AdminStockDto | undefined;
      if (updatedItem) {
        setStocks((prev) => {
          const replaced = prev.map((row) =>
            row.productId === updatedItem.productId ? updatedItem : row,
          );
          return lowOnly ? replaced.filter((row) => row.isLowStock) : replaced;
        });
      }

      setModalState(null);
      setNotice({
        type: "ok",
        text: updatedItem
          ? `Stok "${updatedItem.name}" berhasil diperbarui. Stok akhir: ${formatKg(updatedItem.qtyKg)}.`
          : "Stok berhasil diperbarui.",
      });
    } catch {
      setFormError("Gagal terhubung ke server. Silakan coba kembali.");
    } finally {
      setSubmitting(false);
    }
  }

  async function openHistory(product: AdminStockDto) {
    historyAbortRef.current?.abort();
    const controller = new AbortController();
    historyAbortRef.current = controller;

    setHistoryState({
      product,
      items: [],
      loading: true,
      error: "",
    });

    try {
      const response = await fetch(
        `/api/v1/stocks/${product.productId}/movements`,
        {
          cache: "no-store",
          signal: controller.signal,
        },
      );
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;

      if (!response.ok) {
        setHistoryState((prev) =>
          prev
            ? {
                ...prev,
                loading: false,
                error: data?.error?.message ?? "Gagal memuat riwayat stok.",
              }
            : null,
        );
        return;
      }

      setHistoryState({
        product: data?.product ?? product,
        items: Array.isArray(data?.items) ? data.items : [],
        loading: false,
        error: "",
      });
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError")
      ) {
        return;
      }
      setHistoryState((prev) =>
        prev
          ? {
              ...prev,
              loading: false,
              error: "Gagal terhubung ke server.",
            }
          : null,
      );
    }
  }

  function closeHistory() {
    historyAbortRef.current?.abort();
    setHistoryState(null);
  }

  const amountFieldKey =
    modalState?.kind === "restock"
      ? "amountKg"
      : modalState?.kind === "set"
        ? "targetQtyKg"
        : "deltaKg";

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-4 shadow-sm">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <input
            type="search"
            aria-label="Cari produk di stok"
            placeholder="Cari nama atau kategori produk..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="min-w-[220px] flex-1 rounded-xl border border-[#D9C3A3] bg-white px-3.5 py-2 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
          />
          <select
            aria-label="Filter status stok"
            value={lowOnly ? "low" : "all"}
            onChange={(event) => setLowOnly(event.target.value === "low")}
            className="rounded-xl border border-[#D9C3A3] bg-white px-3.5 py-2 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
          >
            <option value="all">Semua produk</option>
            <option value="low">Stok sedikit saja</option>
          </select>
        </div>
        <p className="text-xs text-[#7A5436]">
          Ambang bawaan stok sedikit: <strong>{formatKg(globalThresholdKg)}</strong>
        </p>
      </section>

      {notice ? (
        <div
          role="status"
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="ml-4 text-xs font-semibold underline"
          >
            Tutup
          </button>
        </div>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] shadow-sm">
        <div className="flex items-center justify-between border-b border-[#EFE3D0] px-5 py-3.5">
          <h2 className="text-base font-semibold text-[#4A2E1B]">
            Daftar Stok Produk ({stocks.length})
          </h2>
          {loadingList ? (
            <span className="text-xs text-[#7A5436]">Memuat...</span>
          ) : null}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-[#EFE3D0] bg-[#FAF2E6] text-xs font-semibold uppercase tracking-wide text-[#6B4A31]">
              <tr>
                <th className="px-5 py-3">Produk</th>
                <th className="px-4 py-3">Stok Saat Ini</th>
                <th className="px-4 py-3">Ambang</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Diperbarui</th>
                <th className="px-5 py-3 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1E6D6]">
              {stocks.map((item) => (
                <tr key={item.productId} className="hover:bg-[#FDF8F0]">
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-[#3B2415]">{item.name}</p>
                    <p className="text-xs text-[#7A5436]">
                      {item.category || "Tanpa kategori"}
                    </p>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#3B2415]">
                        {formatKg(item.qtyKg)}
                      </span>
                      {item.isLowStock ? (
                        <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                          Stok sedikit
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-[#5C3D26]">
                    {formatKg(item.thresholdKg)}
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        item.isActive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-stone-200 text-stone-700"
                      }`}
                    >
                      {item.isActive ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-[#5C3D26]">
                    {formatDateTimeJakarta(item.updatedAt)}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => openMutationModal("restock", item)}
                        className="rounded-lg bg-[#4A2E1B] px-3 py-1.5 text-xs font-semibold text-[#FBF5EC] hover:bg-[#3A2314]"
                      >
                        Tambah stok
                      </button>
                      <button
                        type="button"
                        onClick={() => openMutationModal("adjust", item)}
                        className="rounded-lg border border-[#CBB18D] bg-white px-3 py-1.5 text-xs font-semibold text-[#4A2E1B] hover:bg-[#F3E6D3]"
                      >
                        Koreksi stok
                      </button>
                      <button
                        type="button"
                        onClick={() => openMutationModal("set", item)}
                        className="rounded-lg border border-[#CBB18D] bg-white px-3 py-1.5 text-xs font-semibold text-[#4A2E1B] hover:bg-[#F3E6D3]"
                      >
                        Atur stok menjadi
                      </button>
                      <button
                        type="button"
                        onClick={() => void openHistory(item)}
                        className="rounded-lg border border-[#CBB18D] bg-white px-3 py-1.5 text-xs font-semibold text-[#6B4A31] hover:bg-[#F3E6D3]"
                      >
                        Riwayat
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {stocks.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-8 text-center text-sm text-[#7A5436]"
                  >
                    Tidak ada data stok yang cocok dengan pencarian atau filter.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {modalState ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={
            modalState.kind === "restock"
              ? "Tambah stok"
              : modalState.kind === "set"
                ? "Atur stok menjadi"
                : "Koreksi stok"
          }
        >
          <div className="w-full max-w-md rounded-3xl border border-[#E5D5BE] bg-[#FFFDF9] p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#EFE3D0] pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#4A2E1B]">
                  {modalState.kind === "restock"
                    ? "Tambah Stok"
                    : modalState.kind === "set"
                      ? "Atur Stok Menjadi"
                      : "Koreksi Stok"}
                </h2>
                <p className="text-xs text-[#7A5436]">
                  {modalState.product.name} · Stok saat ini:{" "}
                  <strong>{formatKg(modalState.product.qtyKg)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={closeMutationModal}
                disabled={submitting}
                aria-label="Tutup"
                className="rounded-lg px-2 py-1 text-lg text-[#7A5436] hover:bg-[#F3E6D3]"
              >
                ×
              </button>
            </div>

            <form
              onSubmit={handleSubmitMutation}
              noValidate
              className="mt-4 space-y-3.5"
            >
              <div>
                <label
                  htmlFor="stock-amount"
                  className="block text-sm font-medium text-[#4A2E1B]"
                >
                  {modalState.kind === "restock"
                    ? "Jumlah tambah stok (kg)"
                    : modalState.kind === "set"
                      ? "Atur stok menjadi (kg)"
                      : "Selisih koreksi stok (kg)"}{" "}
                  <span className="text-red-700">*</span>
                </label>
                <input
                  id="stock-amount"
                  name={amountFieldKey}
                  type="text"
                  inputMode="decimal"
                  placeholder={
                    modalState.kind === "restock"
                      ? "10,00"
                      : modalState.kind === "set"
                        ? modalState.product.qtyKg.replace(".", ",")
                        : "-1,50"
                  }
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#D9C3A3] bg-white px-3.5 py-2 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
                />
                <p className="mt-1 text-xs text-[#7A5436]">
                  {modalState.kind === "restock"
                    ? "Gunakan koma untuk desimal, contoh 10,00 atau 1,5."
                    : modalState.kind === "set"
                      ? "Isi jumlah stok akhir yang benar (0 atau lebih), contoh 12,50."
                      : "Boleh negatif untuk pengurangan, contoh -1,50 atau 2,50."}
                </p>
                {fieldErrors[amountFieldKey] ? (
                  <p className="mt-1 text-xs text-red-700">
                    {fieldErrors[amountFieldKey]}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="stock-reason"
                  className="block text-sm font-medium text-[#4A2E1B]"
                >
                  {modalState.kind === "set" ? (
                    "Alasan (opsional)"
                  ) : (
                    <>
                      Alasan <span className="text-red-700">*</span>
                    </>
                  )}
                </label>
                <textarea
                  id="stock-reason"
                  name="reason"
                  rows={2}
                  placeholder={
                    modalState.kind === "restock"
                      ? "Mis. Pasokan telur pagi dari peternak"
                      : modalState.kind === "set"
                        ? `Kosongkan untuk mengisi otomatis: "${DEFAULT_SET_STOCK_REASON}"`
                        : "Mis. Telur pecah saat penimbangan"
                  }
                  value={reasonInput}
                  onChange={(e) => setReasonInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#D9C3A3] bg-white px-3.5 py-2 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
                />
                {fieldErrors.reason ? (
                  <p className="mt-1 text-xs text-red-700">
                    {fieldErrors.reason}
                  </p>
                ) : null}
              </div>

              {formError ? (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
                >
                  {formError}
                </p>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeMutationModal}
                  disabled={submitting}
                  className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] hover:bg-[#F3E6D3]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#4A2E1B] px-4 py-2 text-sm font-semibold text-[#FBF5EC] hover:bg-[#3A2314] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {historyState ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Riwayat perubahan stok"
        >
          <div className="flex max-h-[85vh] w-full max-w-4xl flex-col rounded-3xl border border-[#E5D5BE] bg-[#FFFDF9] p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#EFE3D0] pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#4A2E1B]">
                  Riwayat Stok: {historyState.product.name}
                </h2>
                <p className="text-xs text-[#7A5436]">
                  Stok saat ini:{" "}
                  <strong>{formatKg(historyState.product.qtyKg)}</strong> ·
                  Zona waktu Asia/Jakarta
                </p>
              </div>
              <button
                type="button"
                onClick={closeHistory}
                aria-label="Tutup riwayat"
                className="rounded-lg px-2 py-1 text-lg text-[#7A5436] hover:bg-[#F3E6D3]"
              >
                ×
              </button>
            </div>

            <div className="mt-4 flex-1 overflow-auto">
              {historyState.loading ? (
                <p className="py-8 text-center text-sm text-[#7A5436]">
                  Memuat riwayat stok...
                </p>
              ) : historyState.error ? (
                <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {historyState.error}
                </p>
              ) : historyState.items.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#7A5436]">
                  Belum ada riwayat perubahan stok untuk produk ini.
                </p>
              ) : (
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="border-b border-[#EFE3D0] bg-[#FAF2E6] text-xs font-semibold uppercase tracking-wide text-[#6B4A31]">
                    <tr>
                      <th className="px-3 py-2.5">Waktu (WIB)</th>
                      <th className="px-3 py-2.5">Jenis</th>
                      <th className="px-3 py-2.5">Perubahan</th>
                      <th className="px-3 py-2.5">Stok Akhir</th>
                      <th className="px-3 py-2.5">Alasan</th>
                      <th className="px-3 py-2.5">Pelaku</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1E6D6]">
                    {historyState.items.map((mov) => {
                      const isNegative = mov.deltaKg.startsWith("-");
                      return (
                        <tr key={mov.id}>
                          <td className="px-3 py-2.5 text-xs text-[#5C3D26]">
                            {formatDateTimeJakarta(mov.createdAt)}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-[#3B2415]">
                            {formatMovementTypeLabel(mov)}
                          </td>
                          <td
                            className={`px-3 py-2.5 font-semibold ${
                              isNegative ? "text-red-700" : "text-emerald-800"
                            }`}
                          >
                            {formatSignedKg(mov.deltaKg)}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-[#3B2415]">
                            {formatKg(mov.qtyAfterKg)}
                          </td>
                          <td className="px-3 py-2.5 text-[#5C3D26]">
                            {mov.reason || "-"}
                          </td>
                          <td className="px-3 py-2.5 text-[#5C3D26]">
                            {mov.actorName || "Sistem"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="mt-4 flex justify-end border-t border-[#EFE3D0] pt-3">
              <button
                type="button"
                onClick={closeHistory}
                className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] hover:bg-[#F3E6D3]"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
