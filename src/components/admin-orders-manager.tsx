"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { type AdminOrderDetailDto } from "@/lib/admin-orders";
import {
  formatDateTimeJakarta,
  formatKgValue,
  formatRupiah,
  formatRupiahUpToTwoDecimals,
} from "@/lib/format";
import {
  type AdminOrderAction,
  type AdminOrderStatusFilter,
} from "@/lib/validation/admin-order";

const STATUS_LABELS: Record<string, string> = {
  pending_payment: "Menunggu Pembayaran",
  paid: "Sudah Dibayar",
  processing: "Diproses",
  ready: "Siap / Dikirim",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  expired: "Kedaluwarsa",
};

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: "Menunggu",
  paid: "Lunas",
  failed: "Dibatalkan",
  refunded: "Dikembalikan",
};

const FILTER_OPTIONS: Array<{ value: AdminOrderStatusFilter; label: string }> = [
  { value: "all", label: "Semua Status" },
  { value: "pending_payment", label: "Menunggu Pembayaran" },
  { value: "paid", label: "Sudah Dibayar" },
  { value: "processing", label: "Diproses" },
  { value: "ready", label: "Siap / Dikirim" },
  { value: "completed", label: "Selesai" },
  { value: "cancelled", label: "Dibatalkan" },
  { value: "expired", label: "Kedaluwarsa" },
];

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case "pending_payment":
      return "bg-[#FFF3DC] text-[#8A5300] border-[#E8C88E]";
    case "paid":
      return "bg-[#E7F3FF] text-[#115089] border-[#B4D6F5]";
    case "processing":
      return "bg-[#EFEAFF] text-[#4C2A85] border-[#CEBFF7]";
    case "ready":
      return "bg-[#E6F6F2] text-[#0F5E4E] border-[#A7DFD2]";
    case "completed":
      return "bg-[#EAF5E8] text-[#285A24] border-[#B9D8B4]";
    case "cancelled":
    case "expired":
      return "bg-[#FDF1EF] text-[#8F291E] border-[#E5B8B2]";
    default:
      return "bg-[#F3ECE2] text-[#5C3D26] border-[#E5D5BE]";
  }
}

function getAvailableActions(order: AdminOrderDetailDto): {
  nextAction: Exclude<AdminOrderAction, "cancel"> | null;
  nextLabel: string | null;
  canCancel: boolean;
} {
  let nextAction: Exclude<AdminOrderAction, "cancel"> | null = null;
  let nextLabel: string | null = null;

  if (order.status === "pending_payment") {
    if (order.paymentMethod === "bank_transfer") {
      nextAction = "mark_paid";
      nextLabel = "Tandai dibayar";
    } else {
      nextAction = "process";
      nextLabel = "Proses";
    }
  } else if (order.status === "paid") {
    nextAction = "process";
    nextLabel = "Proses";
  } else if (order.status === "processing") {
    nextAction = "ready";
    nextLabel = "Siap/Dikirim";
  } else if (order.status === "ready") {
    nextAction = "complete";
    nextLabel = "Selesai";
  }

  const canCancel =
    order.status === "pending_payment" ||
    order.status === "paid" ||
    order.status === "processing";

  return { nextAction, nextLabel, canCancel };
}

export function AdminOrdersManager({
  initialOrders,
  initialNewCount,
}: {
  initialOrders: AdminOrderDetailDto[];
  initialNewCount: number;
}) {
  const [orders, setOrders] = useState<AdminOrderDetailDto[]>(initialOrders);
  const [newCount, setNewCount] = useState<number>(initialNewCount);
  const [statusFilter, setStatusFilter] =
    useState<AdminOrderStatusFilter>("all");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(
    initialOrders[0]?.id ?? null,
  );
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const listAbortRef = useRef<AbortController | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [submittingAction, setSubmittingAction] = useState(false);
  const [cancelMode, setCancelMode] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [notice, setNotice] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  const selectedOrder = useMemo(() => {
    if (!selectedOrderId) return orders[0] ?? null;
    return orders.find((o) => o.id === selectedOrderId) ?? orders[0] ?? null;
  }, [orders, selectedOrderId]);

  const fetchOrders = useCallback(
    async (nextFilter: AdminOrderStatusFilter, nextSearch: string) => {
      listAbortRef.current?.abort();
      const controller = new AbortController();
      listAbortRef.current = controller;
      setLoadingList(true);
      try {
        const params = new URLSearchParams();
        if (nextFilter !== "all") params.set("status", nextFilter);
        if (nextSearch) params.set("q", nextSearch);
        const response = await fetch(`/api/v1/admin/orders?${params}`, {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await response.json().catch(() => null)) as {
          orders?: AdminOrderDetailDto[];
          newCount?: number;
          error?: { message?: string };
        } | null;
        if (controller.signal.aborted) return;

        if (!response.ok || !data?.orders) {
          setNotice({
            kind: "error",
            text: data?.error?.message ?? "Gagal memuat daftar pesanan.",
          });
          return;
        }

        setOrders(data.orders);
        if (typeof data.newCount === "number") {
          setNewCount(data.newCount);
        }
        setSelectedOrderId((prev) =>
          prev && data.orders?.some((o) => o.id === prev)
            ? prev
            : (data.orders?.[0]?.id ?? null),
        );
      } catch {
        if (controller.signal.aborted) return;
        setNotice({
          kind: "error",
          text: "Tidak dapat terhubung ke server untuk memuat pesanan.",
        });
      } finally {
        if (listAbortRef.current === controller) {
          setLoadingList(false);
        }
      }
    },
    [],
  );

  async function handleFilterChange(nextFilter: AdminOrderStatusFilter) {
    setStatusFilter(nextFilter);
    setCancelMode(false);
    setCancelReason("");
    setNotice(null);
    await fetchOrders(nextFilter, appliedSearch);
  }

  async function handleSearch(nextSearch: string) {
    const trimmed = nextSearch.trim();
    setSearchInput(trimmed);
    setAppliedSearch(trimmed);
    setCancelMode(false);
    setCancelReason("");
    setNotice(null);
    await fetchOrders(statusFilter, trimmed);
  }

  async function handleOrderAction(
    orderId: string,
    action: AdminOrderAction,
    reason?: string,
  ) {
    if (submittingAction) return;
    setNotice(null);
    setSubmittingAction(true);

    try {
      const response = await fetch(
        `/api/v1/admin/orders/${encodeURIComponent(orderId)}/action`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            reason: action === "cancel" ? reason : undefined,
          }),
        },
      );

      const data = (await response.json().catch(() => null)) as {
        order?: AdminOrderDetailDto;
        error?: { message?: string };
      } | null;

      if (!response.ok || !data?.order) {
        setNotice({
          kind: "error",
          text: data?.error?.message ?? "Gagal memperbarui status pesanan.",
        });
        return;
      }

      setCancelMode(false);
      setCancelReason("");
      setNotice({
        kind: "ok",
        text: `Status pesanan ${data.order.orderNo} berhasil diperbarui menjadi ${
          STATUS_LABELS[data.order.status] ?? data.order.status
        }.`,
      });
      setSelectedOrderId(data.order.id);
      await fetchOrders(statusFilter, appliedSearch);
    } catch {
      setNotice({
        kind: "error",
        text: "Terjadi kesalahan koneksi saat memperbarui pesanan.",
      });
    } finally {
      setSubmittingAction(false);
    }
  }

  const actions = selectedOrder ? getAvailableActions(selectedOrder) : null;

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => void handleFilterChange(opt.value)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                statusFilter === opt.value
                  ? "bg-[#4A2E1B] text-[#FFFDF9]"
                  : "border border-[#D9C3A3] bg-white text-[#4A2E1B] hover:bg-[#F3E6D3]"
              }`}
            >
              {opt.label}
              {opt.value === "pending_payment" && newCount > 0
                ? ` (${newCount})`
                : ""}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={loadingList}
          onClick={() => void fetchOrders(statusFilter, appliedSearch)}
          className="rounded-xl border border-[#CBB18D] bg-white px-3.5 py-2 text-xs font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3] disabled:opacity-50 sm:text-sm"
        >
          {loadingList ? "Memuat..." : "Muat Ulang"}
        </button>

        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSearch(searchInput);
          }}
          className="flex w-full flex-wrap items-center gap-2"
        >
          <input
            type="search"
            aria-label="Cari nomor pesanan atau nama pelanggan"
            placeholder="Cari nomor pesanan atau nama pelanggan"
            maxLength={100}
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            className="min-w-0 flex-1 basis-full rounded-xl border border-[#CBB18D] sm:basis-0 bg-white px-3.5 py-2 text-sm text-[#3B2415] placeholder:text-[#A48D78] focus:border-[#4A2E1B] focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#4A2E1B] px-4 py-2 text-sm font-semibold text-[#FFFDF9] transition-colors hover:bg-[#3A2314]"
          >
            Cari
          </button>
          {appliedSearch ? (
            <button
              type="button"
              onClick={() => void handleSearch("")}
              className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] transition-colors hover:bg-[#F3E6D3]"
            >
              Hapus Pencarian
            </button>
          ) : null}
        </form>
      </section>

      {notice ? (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className={`rounded-2xl border px-4 py-3 text-sm ${
            notice.kind === "error"
              ? "border-[#D98276] bg-[#FDF1EF] text-[#8F291E]"
              : "border-[#B9D8B4] bg-[#EAF5E8] text-[#285A24]"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      {orders.length === 0 ? (
        <section className="rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-8 text-center shadow-sm">
          <h2 className="text-lg font-bold text-[#4A2E1B]">
            {appliedSearch
              ? "Pesanan tidak ditemukan"
              : "Belum ada pesanan pada filter ini"}
          </h2>
          <p className="mt-1.5 text-sm text-[#6B4A31]">
            {appliedSearch
              ? `Tidak ada pesanan yang cocok dengan "${appliedSearch}" pada filter ini.`
              : "Pesanan online yang masuk dari pelanggan akan tampil di sini."}
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          <section
            aria-label="Daftar pesanan online"
            className="flex flex-col gap-3 lg:col-span-5"
          >
            {orders.map((order) => {
              const isSelected = selectedOrder?.id === order.id;
              return (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => {
                    setSelectedOrderId(order.id);
                    setCancelMode(false);
                    setCancelReason("");
                    setNotice(null);
                  }}
                  className={`w-full rounded-2xl border p-4 text-left shadow-sm transition-colors ${
                    isSelected
                      ? "border-[#4A2E1B] bg-[#FFF8EE]"
                      : "border-[#E5D5BE] bg-[#FFFDF9] hover:bg-[#FDF6EC]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-[#4A2E1B]">
                      {order.orderNo}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getStatusBadgeClass(
                        order.status,
                      )}`}
                    >
                      {STATUS_LABELS[order.status] ?? order.status}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-[#3B2415]">
                    {order.customerName} • {order.customerPhone}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[#7A5436]">
                    <span>
                      {order.paymentMethod === "bank_transfer"
                        ? "Transfer Bank"
                        : "COD"}{" "}
                      • {formatDateTimeJakarta(order.createdAt)}
                    </span>
                    <span className="font-bold text-[#4A2E1B] tabular-nums">
                      {formatRupiah(order.total)}
                    </span>
                  </div>
                </button>
              );
            })}
          </section>

          {selectedOrder ? (
            <section
              aria-label="Detail pesanan"
              className="flex flex-col gap-5 rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-5 shadow-sm lg:col-span-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5D5BE] pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#7A5436]">
                    Detail Pesanan
                  </p>
                  <h2 className="mt-0.5 font-mono text-xl font-bold text-[#4A2E1B]">
                    {selectedOrder.orderNo}
                  </h2>
                  <p className="mt-1 text-xs text-[#7A5436]">
                    Dibuat: {formatDateTimeJakarta(selectedOrder.createdAt)}
                  </p>
                </div>
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-bold ${getStatusBadgeClass(
                    selectedOrder.status,
                  )}`}
                >
                  {STATUS_LABELS[selectedOrder.status] ?? selectedOrder.status}
                </span>
              </div>

              <dl className="grid grid-cols-1 gap-3 rounded-xl border border-[#EADBC5] bg-[#FBF5EC] p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-[#7A5436]">Nama Pembeli</dt>
                  <dd className="font-semibold text-[#3B2415]">
                    {selectedOrder.customerName}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#7A5436]">Nomor Telepon</dt>
                  <dd className="font-mono font-semibold text-[#3B2415]">
                    {selectedOrder.customerPhone}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-[#7A5436]">Alamat Pengantaran</dt>
                  <dd className="font-medium text-[#3B2415]">
                    {selectedOrder.shipAddress}
                  </dd>
                </div>
                {selectedOrder.customerNote ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-[#7A5436]">Catatan Pembeli</dt>
                    <dd className="font-medium text-[#3B2415]">
                      {selectedOrder.customerNote}
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-xs text-[#7A5436]">Metode Pembayaran</dt>
                  <dd className="font-semibold text-[#3B2415]">
                    {selectedOrder.paymentMethod === "bank_transfer"
                      ? "Transfer Bank"
                      : "COD (Bayar di Tempat)"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#7A5436]">Status Pembayaran</dt>
                  <dd className="font-semibold text-[#3B2415]">
                    {PAYMENT_STATUS_LABELS[selectedOrder.paymentStatus] ??
                      selectedOrder.paymentStatus}
                    {selectedOrder.paidAt
                      ? ` (${formatDateTimeJakarta(selectedOrder.paidAt)})`
                      : ""}
                  </dd>
                </div>
                {selectedOrder.cancelReason ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-[#9E2A2B]">
                      Alasan Pembatalan
                    </dt>
                    <dd className="font-semibold text-[#8F291E]">
                      {selectedOrder.cancelReason}
                    </dd>
                  </div>
                ) : null}
              </dl>

              <div>
                <h3 className="text-sm font-bold text-[#4A2E1B]">
                  Barang Pesanan
                </h3>
                <ul className="mt-2 space-y-2 border-b border-[#E5D5BE] pb-3 text-sm">
                  {selectedOrder.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-3"
                    >
                      <div>
                        <p className="font-semibold text-[#3B2415]">
                          {item.productName}
                        </p>
                        <p className="text-xs text-[#7A5436]">
                          {formatKgValue(item.qtyKg)} kg x{" "}
                          {formatRupiah(item.unitPrice)}
                        </p>
                      </div>
                      <span className="font-semibold text-[#3B2415] tabular-nums">
                        {formatRupiahUpToTwoDecimals(item.lineTotal)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex items-center justify-between text-base font-bold text-[#4A2E1B]">
                  <span>Total Bayar</span>
                  <span className="tabular-nums">
                    {formatRupiah(selectedOrder.total)}
                  </span>
                </div>
              </div>

              {actions && (actions.nextAction || actions.canCancel) ? (
                <div className="space-y-3 rounded-xl border border-[#E5D5BE] bg-white p-4">
                  <h3 className="text-sm font-bold text-[#4A2E1B]">
                    Tindakan Admin
                  </h3>
                  <div className="flex flex-wrap gap-2.5">
                    {actions.nextAction && actions.nextLabel ? (
                      <button
                        type="button"
                        disabled={submittingAction}
                        onClick={() =>
                          void handleOrderAction(
                            selectedOrder.id,
                            actions.nextAction!,
                          )
                        }
                        className="rounded-xl bg-[#4A2E1B] px-4 py-2.5 text-sm font-bold text-[#FFFDF9] transition-colors hover:bg-[#3A2314] disabled:opacity-50"
                      >
                        {submittingAction ? "Memproses..." : actions.nextLabel}
                      </button>
                    ) : null}

                    {actions.canCancel ? (
                      <button
                        type="button"
                        disabled={submittingAction}
                        onClick={() => setCancelMode((prev) => !prev)}
                        className="rounded-xl border border-[#D98276] bg-white px-4 py-2.5 text-sm font-semibold text-[#9E2A2B] transition-colors hover:bg-[#FDF1EF] disabled:opacity-50"
                      >
                        {cancelMode ? "Tutup Pembatalan" : "Batalkan"}
                      </button>
                    ) : null}
                  </div>

                  {cancelMode ? (
                    <div className="space-y-2.5 border-t border-[#F0E3D1] pt-3">
                      <label
                        htmlFor="cancel-reason-input"
                        className="block text-xs font-semibold text-[#4A2E1B]"
                      >
                        Alasan Pembatalan <span className="text-[#9E2A2B]">*</span>
                      </label>
                      <textarea
                        id="cancel-reason-input"
                        rows={2}
                        maxLength={300}
                        value={cancelReason}
                        onChange={(event) => setCancelReason(event.target.value)}
                        placeholder="Contoh: Pembeli membatalkan atau alamat tidak terjangkau"
                        className="w-full rounded-xl border border-[#CBB18D] bg-white px-3 py-2 text-sm text-[#3B2415] focus:border-[#4A2E1B] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={submittingAction}
                        onClick={() =>
                          void handleOrderAction(
                            selectedOrder.id,
                            "cancel",
                            cancelReason,
                          )
                        }
                        className="rounded-xl bg-[#9E2A2B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#7D1F20] disabled:opacity-50"
                      >
                        {submittingAction
                          ? "Membatalkan..."
                          : "Konfirmasi Batalkan & Kembalikan Stok"}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div>
                <h3 className="text-sm font-bold text-[#4A2E1B]">
                  Riwayat Status
                </h3>
                <ul className="mt-2 space-y-2 text-xs">
                  {selectedOrder.history.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-xl border border-[#EADBC5] bg-[#FBF5EC] px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#4A2E1B]">
                          {item.fromStatus
                            ? `${STATUS_LABELS[item.fromStatus] ?? item.fromStatus} -> `
                            : ""}
                          {STATUS_LABELS[item.toStatus] ?? item.toStatus}
                        </span>
                        <span className="text-[#7A5436]">
                          {formatDateTimeJakarta(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[#5C3D26]">
                        Oleh:{" "}
                        {item.actorName ||
                          (item.actorType === "customer"
                            ? "Pelanggan"
                            : item.actorType === "system"
                              ? "Sistem"
                              : "Admin")}
                        {item.note ? ` • Catatan: ${item.note}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
