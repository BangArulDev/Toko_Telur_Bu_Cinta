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
  ADMIN_ORDER_PAGE_SIZE,
  type AdminOrderAction,
  type AdminOrderStatusFilter,
} from "@/lib/validation/admin-order";
import { getStaffOrderStatusLabel } from "@/lib/order-status";
import { ORDERS_CHANGED_EVENT } from "./new-order-badge";
import { useVisiblePolling } from "./use-visible-polling";

const ORDER_REFRESH_MS = 15000;

/** Nomor pembeli sudah tersimpan dalam format 62… seperti yang diminta wa.me. */
function buildWhatsAppUrl(order: { customerPhone: string; orderNo: string }): string {
  const text = `Halo, kami dari Toko Telur Bu Cinta ingin menghubungi Anda tentang pesanan ${order.orderNo}.`;
  return `https://wa.me/${order.customerPhone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: "Menunggu",
  paid: "Lunas",
  failed: "Dibatalkan",
  refunded: "Dikembalikan",
};

const FILTER_OPTIONS: Array<{ value: AdminOrderStatusFilter; label: string }> = [
  { value: "all", label: "Semua Status" },
  { value: "pending_payment", label: "Pesanan Baru" },
  { value: "paid", label: "Sudah Dibayar" },
  { value: "processing", label: "Diproses" },
  { value: "ready", label: "Siap / Dikirim" },
  { value: "completed", label: "Selesai" },
  { value: "cancelled", label: "Dibatalkan" },
  { value: "expired", label: "Kedaluwarsa" },
  { value: "refund_due", label: "Dana Perlu Dikembalikan" },
];

type ConfirmableAction = "cancel" | "fail_delivery" | "confirm_refund";

const CONFIRMABLE_ACTIONS: Record<
  ConfirmableAction,
  { label: string; confirmLabel: string; reasonLabel?: string; example?: string }
> = {
  cancel: {
    label: "Batalkan",
    confirmLabel: "Konfirmasi Batalkan & Kembalikan Stok",
    reasonLabel: "Alasan Pembatalan",
    example: "Contoh: Pembeli membatalkan atau alamat tidak terjangkau",
  },
  fail_delivery: {
    label: "Gagal dikirim",
    confirmLabel: "Konfirmasi Gagal Dikirim & Kembalikan Stok",
    reasonLabel: "Alasan Gagal Dikirim",
    example: "Contoh: Pembeli menolak atau tidak ada di rumah",
  },
  confirm_refund: {
    label: "Dana sudah dikembalikan",
    confirmLabel: "Ya, uang sudah saya kembalikan",
  },
};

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
      return "bg-success-soft text-success border-success-line";
    case "cancelled":
    case "expired":
      return "bg-danger-soft text-danger border-danger-line";
    default:
      return "bg-tint text-soft border-line";
  }
}

function isRefundDue(order: AdminOrderDetailDto): boolean {
  return order.status === "cancelled" && order.paymentStatus === "paid";
}

function getAvailableActions(order: AdminOrderDetailDto): {
  nextAction: AdminOrderAction | null;
  nextLabel: string | null;
  confirmable: ConfirmableAction | null;
} {
  let nextAction: AdminOrderAction | null = null;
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

  let confirmable: ConfirmableAction | null = null;
  if (["pending_payment", "paid", "processing"].includes(order.status)) {
    confirmable = "cancel";
  } else if (order.status === "ready") {
    confirmable = "fail_delivery";
  } else if (isRefundDue(order)) {
    confirmable = "confirm_refund";
  }

  return { nextAction, nextLabel, confirmable };
}

export function AdminOrdersManager({
  initialOrders,
  initialNewCount,
  initialRefundDueCount,
  initialHasMore,
}: {
  initialOrders: AdminOrderDetailDto[];
  initialNewCount: number;
  initialRefundDueCount: number;
  initialHasMore: boolean;
}) {
  const [orders, setOrders] = useState<AdminOrderDetailDto[]>(initialOrders);
  const [newCount, setNewCount] = useState<number>(initialNewCount);
  const [refundDueCount, setRefundDueCount] = useState(initialRefundDueCount);
  const [statusFilter, setStatusFilter] =
    useState<AdminOrderStatusFilter>("all");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(
    initialOrders[0]?.id ?? null,
  );
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [hasMore, setHasMore] = useState(initialHasMore);
  const limitRef = useRef(ADMIN_ORDER_PAGE_SIZE);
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
    async (
      nextFilter: AdminOrderStatusFilter,
      nextSearch: string,
      options?: { silent?: boolean },
    ) => {
      listAbortRef.current?.abort();
      const controller = new AbortController();
      listAbortRef.current = controller;
      if (!options?.silent) setLoadingList(true);
      try {
        const params = new URLSearchParams();
        if (nextFilter !== "all") params.set("status", nextFilter);
        if (nextSearch) params.set("q", nextSearch);
        params.set("limit", String(limitRef.current));
        const response = await fetch(`/api/v1/admin/orders?${params}`, {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await response.json().catch(() => null)) as {
          orders?: AdminOrderDetailDto[];
          newCount?: number;
          refundDueCount?: number;
          hasMore?: boolean;
          error?: { message?: string };
        } | null;
        if (controller.signal.aborted) return;

        if (!response.ok || !data?.orders) {
          if (options?.silent) return;
          setNotice({
            kind: "error",
            text: data?.error?.message ?? "Gagal memuat daftar pesanan.",
          });
          return;
        }

        setOrders(data.orders);
        setHasMore(data.hasMore === true);
        if (typeof data.newCount === "number") {
          setNewCount(data.newCount);
        }
        if (typeof data.refundDueCount === "number") {
          setRefundDueCount(data.refundDueCount);
        }
        setSelectedOrderId((prev) =>
          prev && data.orders?.some((o) => o.id === prev)
            ? prev
            : (data.orders?.[0]?.id ?? null),
        );
      } catch {
        if (controller.signal.aborted || options?.silent) return;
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

  // Pesanan baru muncul sendiri; berhenti sementara saat admin sedang bertindak
  useVisiblePolling(() => {
    if (submittingAction || cancelMode || loadingList) return;
    void fetchOrders(statusFilter, appliedSearch, { silent: true });
  }, ORDER_REFRESH_MS);

  async function handleFilterChange(nextFilter: AdminOrderStatusFilter) {
    setStatusFilter(nextFilter);
    limitRef.current = ADMIN_ORDER_PAGE_SIZE;
    setCancelMode(false);
    setCancelReason("");
    setNotice(null);
    await fetchOrders(nextFilter, appliedSearch);
  }

  async function handleSearch(nextSearch: string) {
    const trimmed = nextSearch.trim();
    setSearchInput(trimmed);
    setAppliedSearch(trimmed);
    limitRef.current = ADMIN_ORDER_PAGE_SIZE;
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
            reason,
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
        text:
          action === "confirm_refund"
            ? `Pengembalian dana pesanan ${data.order.orderNo} sudah dicatat.`
            : `Status pesanan ${data.order.orderNo} berhasil diperbarui menjadi ${
                getStaffOrderStatusLabel(data.order.status, data.order.paymentMethod)
              }.`,
      });
      setSelectedOrderId(data.order.id);
      window.dispatchEvent(new Event(ORDERS_CHANGED_EVENT));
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
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper p-4">
        <div className="flex flex-wrap items-center gap-2">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => void handleFilterChange(opt.value)}
              className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                statusFilter === opt.value
                  ? "bg-primary text-paper"
                  : "border border-edge bg-white text-primary hover:bg-sage"
              }`}
            >
              {opt.label}
              {opt.value === "pending_payment" && newCount > 0
                ? ` (${newCount})`
                : ""}
              {opt.value === "refund_due" && refundDueCount > 0
                ? ` (${refundDueCount})`
                : ""}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={loadingList}
          onClick={() => void fetchOrders(statusFilter, appliedSearch)}
          className="rounded-md border border-edge bg-white px-3.5 py-2 text-xs font-semibold text-primary transition-colors hover:bg-sage disabled:opacity-50 sm:text-sm"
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
            className="min-w-0 flex-1 basis-full rounded-md border border-edge sm:basis-0 bg-white px-3.5 py-2 text-sm text-ink placeholder:text-faint focus:border-primary focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-primary-hover"
          >
            Cari
          </button>
          {appliedSearch ? (
            <button
              type="button"
              onClick={() => void handleSearch("")}
              className="rounded-md border border-edge bg-white px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-sage"
            >
              Hapus Pencarian
            </button>
          ) : null}
        </form>
      </section>

      {notice ? (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm ${
            notice.kind === "error"
              ? "border-danger-line bg-danger-soft text-danger"
              : "border-success-line bg-success-soft text-success"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      {orders.length === 0 ? (
        <section className="rounded-xl border border-line bg-paper p-8 text-center">
          <h2 className="text-lg font-serif font-medium text-primary">
            {appliedSearch
              ? "Pesanan tidak ditemukan"
              : "Belum ada pesanan pada filter ini"}
          </h2>
          <p className="mt-1.5 text-sm text-muted">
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
                  className={`w-full rounded-xl border p-4 text-left transition-colors ${
                    isSelected
                      ? "border-primary bg-success-soft"
                      : "border-line bg-paper hover:bg-cream"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-primary">
                      {order.orderNo}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getStatusBadgeClass(
                        order.status,
                      )}`}
                    >
                      {getStaffOrderStatusLabel(order.status, order.paymentMethod)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-ink">
                    {order.customerName} • {order.customerPhone}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted">
                    <span>
                      {order.paymentMethod === "bank_transfer"
                        ? "Transfer Bank"
                        : "COD"}{" "}
                      • {formatDateTimeJakarta(order.createdAt)}
                    </span>
                    <span className="font-bold text-primary tabular-nums">
                      {formatRupiah(order.total)}
                    </span>
                  </div>
                </button>
              );
            })}
            {hasMore ? (
              <button
                type="button"
                disabled={loadingList}
                onClick={() => {
                  limitRef.current += ADMIN_ORDER_PAGE_SIZE;
                  void fetchOrders(statusFilter, appliedSearch);
                }}
                className="rounded-md border border-edge bg-white px-4 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-sage disabled:opacity-50"
              >
                {loadingList ? "Memuat..." : "Tampilkan lebih banyak"}
              </button>
            ) : null}
          </section>

          {selectedOrder ? (
            <section
              aria-label="Detail pesanan"
              className="flex flex-col gap-5 rounded-xl border border-line bg-paper p-5 lg:col-span-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand">
                    Detail Pesanan
                  </p>
                  <h2 className="mt-0.5 font-mono text-xl font-bold text-primary">
                    {selectedOrder.orderNo}
                  </h2>
                  <p className="mt-1 text-xs text-muted">
                    Dibuat: {formatDateTimeJakarta(selectedOrder.createdAt)}
                  </p>
                </div>
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-bold ${getStatusBadgeClass(
                    selectedOrder.status,
                  )}`}
                >
                  {getStaffOrderStatusLabel(
                    selectedOrder.status,
                    selectedOrder.paymentMethod,
                  )}
                </span>
              </div>

              <dl className="grid grid-cols-1 gap-3 rounded-md border border-line bg-cream p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted">Nama Pembeli</dt>
                  <dd className="font-semibold text-ink">
                    {selectedOrder.customerName}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Nomor Telepon</dt>
                  <dd className="font-mono font-semibold text-ink">
                    {selectedOrder.customerPhone}
                  </dd>
                  <dd className="mt-1.5">
                    <a
                      href={buildWhatsAppUrl(selectedOrder)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex rounded-md border border-edge bg-white px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-sage"
                    >
                      Chat WhatsApp
                    </a>
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted">Alamat Pengantaran</dt>
                  <dd className="font-medium text-ink">
                    {selectedOrder.shipAddress}
                  </dd>
                </div>
                {selectedOrder.customerNote ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-muted">Catatan Pembeli</dt>
                    <dd className="font-medium text-ink">
                      {selectedOrder.customerNote}
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-xs text-muted">Metode Pembayaran</dt>
                  <dd className="font-semibold text-ink">
                    {selectedOrder.paymentMethod === "bank_transfer"
                      ? "Transfer Bank"
                      : "COD (Bayar di Tempat)"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Status Pembayaran</dt>
                  <dd className="font-semibold text-ink">
                    {isRefundDue(selectedOrder)
                      ? "Dana perlu dikembalikan"
                      : (PAYMENT_STATUS_LABELS[selectedOrder.paymentStatus] ??
                        selectedOrder.paymentStatus)}
                    {selectedOrder.paidAt
                      ? ` (${formatDateTimeJakarta(selectedOrder.paidAt)})`
                      : ""}
                  </dd>
                </div>
                {selectedOrder.cancelReason ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-danger">
                      Alasan Pembatalan
                    </dt>
                    <dd className="font-semibold text-danger">
                      {selectedOrder.cancelReason}
                    </dd>
                  </div>
                ) : null}
              </dl>

              <div>
                <h3 className="text-sm font-bold text-primary">
                  Barang Pesanan
                </h3>
                <ul className="mt-2 space-y-2 border-b border-line pb-3 text-sm">
                  {selectedOrder.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-3"
                    >
                      <div>
                        <p className="font-semibold text-ink">
                          {item.productName}
                        </p>
                        <p className="text-xs text-muted">
                          {formatKgValue(item.qtyKg)} kg x{" "}
                          {formatRupiah(item.unitPrice)}
                        </p>
                      </div>
                      <span className="font-semibold text-ink tabular-nums">
                        {formatRupiahUpToTwoDecimals(item.lineTotal)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex items-center justify-between text-base font-bold text-primary">
                  <span>Total Bayar</span>
                  <span className="tabular-nums">
                    {formatRupiah(selectedOrder.total)}
                  </span>
                </div>
              </div>

              {actions && (actions.nextAction || actions.confirmable) ? (
                <div className="space-y-3 rounded-md border border-line bg-white p-4">
                  <h3 className="text-sm font-bold text-primary">
                    Tindakan Admin
                  </h3>
                  {isRefundDue(selectedOrder) ? (
                    <p className="text-sm text-danger">
                      Pembeli sudah membayar {formatRupiah(selectedOrder.total)}.
                      Kembalikan uangnya, lalu catat di sini.
                    </p>
                  ) : null}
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
                        className="rounded-md bg-primary px-4 py-2.5 text-sm font-bold text-paper transition-colors hover:bg-primary-hover disabled:opacity-50"
                      >
                        {submittingAction ? "Memproses..." : actions.nextLabel}
                      </button>
                    ) : null}

                    {actions.confirmable ? (
                      <button
                        type="button"
                        disabled={submittingAction}
                        onClick={() => setCancelMode((prev) => !prev)}
                        className="rounded-md border border-danger-line bg-white px-4 py-2.5 text-sm font-semibold text-danger transition-colors hover:bg-danger-soft disabled:opacity-50"
                      >
                        {cancelMode
                          ? "Tutup"
                          : CONFIRMABLE_ACTIONS[actions.confirmable].label}
                      </button>
                    ) : null}
                  </div>

                  {cancelMode && actions.confirmable ? (
                    <div className="space-y-2.5 border-t border-line pt-3">
                      {CONFIRMABLE_ACTIONS[actions.confirmable].reasonLabel ? (
                        <>
                          <label
                            htmlFor="cancel-reason-input"
                            className="block text-xs font-semibold text-primary"
                          >
                            {CONFIRMABLE_ACTIONS[actions.confirmable].reasonLabel}{" "}
                            <span className="text-danger">*</span>
                          </label>
                          <textarea
                            id="cancel-reason-input"
                            rows={2}
                            maxLength={300}
                            value={cancelReason}
                            onChange={(event) => setCancelReason(event.target.value)}
                            placeholder={CONFIRMABLE_ACTIONS[actions.confirmable].example}
                            className="w-full rounded-md border border-edge bg-white px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
                          />
                        </>
                      ) : null}
                      <button
                        type="button"
                        disabled={submittingAction}
                        onClick={() =>
                          void handleOrderAction(
                            selectedOrder.id,
                            actions.confirmable!,
                            cancelReason,
                          )
                        }
                        className="rounded-md bg-danger px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-danger disabled:opacity-50"
                      >
                        {submittingAction
                          ? "Memproses..."
                          : CONFIRMABLE_ACTIONS[actions.confirmable].confirmLabel}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div>
                <h3 className="text-sm font-bold text-primary">
                  Riwayat Status
                </h3>
                <ul className="mt-2 space-y-2 text-xs">
                  {selectedOrder.history.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-md border border-line bg-cream px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-primary">
                          {item.fromStatus
                            ? `${getStaffOrderStatusLabel(item.fromStatus, selectedOrder.paymentMethod)} -> `
                            : ""}
                          {getStaffOrderStatusLabel(item.toStatus, selectedOrder.paymentMethod)}
                        </span>
                        <span className="text-muted">
                          {formatDateTimeJakarta(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-soft">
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
