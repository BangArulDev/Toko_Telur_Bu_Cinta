"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { formatKg, formatRupiah } from "@/lib/format";
import { isLowStock } from "@/lib/low-stock";
import type { AdminProductDto } from "@/lib/products";
import {
  createProductSchema,
  quickPriceSchema,
  updateProductSchema,
} from "@/lib/validation/product";

type StatusFilter = "all" | "active" | "inactive";

type FormValues = {
  name: string;
  category: string;
  description: string;
  pricePerKg: string;
  costPerKg: string;
  initialStockKg: string;
  photoUrl: string;
  isActive: boolean;
};

type ConfirmState =
  | { kind: "deactivate"; product: AdminProductDto }
  | { kind: "delete"; product: AdminProductDto }
  | null;

const EMPTY_FORM: FormValues = {
  name: "",
  category: "",
  description: "",
  pricePerKg: "",
  costPerKg: "",
  initialStockKg: "",
  photoUrl: "",
  isActive: true,
};

function toFormValues(product: AdminProductDto): FormValues {
  return {
    name: product.name,
    category: product.category ?? "",
    description: product.description ?? "",
    pricePerKg: product.pricePerKg,
    costPerKg: product.costPerKg,
    initialStockKg: product.qtyKg,
    photoUrl: product.photoUrl ?? "",
    isActive: product.isActive,
  };
}

export function AdminProductsManager({
  initialProducts,
  globalThresholdKg,
}: {
  initialProducts: AdminProductDto[];
  globalThresholdKg: string;
}) {
  const [products, setProducts] = useState<AdminProductDto[]>(initialProducts);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [loadingList, setLoadingList] = useState(false);
  const lastFetchedFilterRef = useRef<{ q: string; status: StatusFilter }>({
    q: "",
    status: "all",
  });
  const abortControllerRef = useRef<AbortController | null>(null);

  const [editorMode, setEditorMode] = useState<
    { kind: "create" } | { kind: "edit"; product: AdminProductDto } | null
  >(null);
  const [formValues, setFormValues] = useState<FormValues>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [confirmAction, setConfirmAction] = useState<ConfirmState>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [quickPriceEdit, setQuickPriceEdit] = useState<{
    productId: string;
    pricePerKg: string;
    costPerKg: string;
  } | null>(null);
  const [quickPriceBusy, setQuickPriceBusy] = useState(false);
  const [quickPriceError, setQuickPriceError] = useState("");
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(
    null,
  );

  const fetchProducts = useCallback(
    async (q: string, status: StatusFilter) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      lastFetchedFilterRef.current = { q, status };
      setLoadingList(true);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set("q", q.trim());
        params.set("status", status);
        const response = await fetch(`/api/v1/products?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setNotice({
            type: "err",
            text: data?.error?.message ?? "Gagal memuat daftar produk.",
          });
          return;
        }
        setProducts(Array.isArray(data?.items) ? data.items : []);
      } catch (error) {
        if (
          controller.signal.aborted ||
          (error instanceof DOMException && error.name === "AbortError")
        ) {
          return;
        }
        setNotice({ type: "err", text: "Gagal terhubung ke server." });
      } finally {
        if (abortControllerRef.current === controller) {
          setLoadingList(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (
      lastFetchedFilterRef.current.q === searchQuery &&
      lastFetchedFilterRef.current.status === statusFilter
    ) {
      return;
    }
    const timer = setTimeout(() => {
      void fetchProducts(searchQuery, statusFilter);
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchProducts, searchQuery, statusFilter]);

  function openCreateModal() {
    setEditorMode({ kind: "create" });
    setFormValues(EMPTY_FORM);
    setFieldErrors({});
    setFormError("");
  }

  function openEditModal(product: AdminProductDto) {
    setEditorMode({ kind: "edit", product });
    setFormValues(toFormValues(product));
    setFieldErrors({});
    setFormError("");
  }

  function closeEditor() {
    if (submitting) return;
    setEditorMode(null);
    setFieldErrors({});
    setFormError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editorMode) return;

    setFieldErrors({});
    setFormError("");

    const payload =
      editorMode.kind === "create"
        ? {
            name: formValues.name,
            category: formValues.category,
            description: formValues.description,
            pricePerKg: formValues.pricePerKg,
            costPerKg: formValues.costPerKg,
            initialStockKg: formValues.initialStockKg,
            photoUrl: formValues.photoUrl,
          }
        : {
            name: formValues.name,
            category: formValues.category,
            description: formValues.description,
            pricePerKg: formValues.pricePerKg,
            costPerKg: formValues.costPerKg,
            photoUrl: formValues.photoUrl,
            isActive: formValues.isActive,
          };

    const schema =
      editorMode.kind === "create" ? createProductSchema : updateProductSchema;
    const clientParsed = schema.safeParse(payload);

    if (!clientParsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of clientParsed.error.issues) {
        const key = issue.path.map(String).join(".") || "_form";
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      setFormError(clientParsed.error.issues[0]?.message ?? "Periksa kembali isian formulir.");
      return;
    }

    setSubmitting(true);
    try {
      const url =
        editorMode.kind === "create"
          ? "/api/v1/products"
          : `/api/v1/products/${editorMode.product.id}`;
      const method = editorMode.kind === "create" ? "POST" : "PUT";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        if (data?.error?.fieldErrors) {
          setFieldErrors(data.error.fieldErrors);
        }
        setFormError(data?.error?.message ?? "Gagal menyimpan produk.");
        return;
      }

      setEditorMode(null);
      setNotice({
        type: "ok",
        text:
          editorMode.kind === "create"
            ? "Produk baru berhasil ditambahkan."
            : "Perubahan produk berhasil disimpan.",
      });
      await fetchProducts(searchQuery, statusFilter);
    } catch {
      setFormError("Gagal terhubung ke server. Silakan coba kembali.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmAction() {
    if (!confirmAction) return;
    setActionBusy(true);
    try {
      const modeParam =
        confirmAction.kind === "deactivate" ? "?mode=deactivate" : "";
      const response = await fetch(
        `/api/v1/products/${confirmAction.product.id}${modeParam}`,
        { method: "DELETE" },
      );
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setNotice({
          type: "err",
          text: data?.error?.message ?? "Gagal memproses produk.",
        });
        return;
      }
      setConfirmAction(null);
      setNotice({
        type: "ok",
        text: data?.message ?? "Status produk diperbarui.",
      });
      await fetchProducts(searchQuery, statusFilter);
    } catch {
      setNotice({ type: "err", text: "Gagal terhubung ke server." });
    } finally {
      setActionBusy(false);
    }
  }

  function startQuickPriceEdit(product: AdminProductDto) {
    setQuickPriceEdit({
      productId: product.id,
      pricePerKg: product.pricePerKg,
      costPerKg: product.costPerKg,
    });
    setQuickPriceError("");
  }

  function cancelQuickPriceEdit() {
    if (quickPriceBusy) return;
    setQuickPriceEdit(null);
    setQuickPriceError("");
  }

  async function saveQuickPriceEdit(product: AdminProductDto) {
    if (!quickPriceEdit || quickPriceBusy) return;

    const parsed = quickPriceSchema.safeParse({
      pricePerKg: quickPriceEdit.pricePerKg,
      costPerKg: quickPriceEdit.costPerKg,
    });
    if (!parsed.success) {
      setQuickPriceError(
        parsed.error.issues[0]?.message ?? "Harga tidak valid.",
      );
      return;
    }

    setQuickPriceError("");
    setQuickPriceBusy(true);
    try {
      const response = await fetch(`/api/v1/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.item) {
        setQuickPriceError(
          data?.error?.message ?? "Gagal menyimpan perubahan harga.",
        );
        return;
      }

      const updatedItem = data.item as AdminProductDto;
      setProducts((prev) =>
        prev.map((row) =>
          row.id === updatedItem.id ? updatedItem : row,
        ),
      );
      setQuickPriceEdit(null);
      setNotice({
        type: "ok",
        text: `Harga "${updatedItem.name}" berhasil diperbarui.`,
      });
    } catch {
      setQuickPriceError("Gagal terhubung ke server.");
    } finally {
      setQuickPriceBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5D5BE] bg-[#FFFDF9] p-4 shadow-sm">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <input
            type="search"
            aria-label="Cari produk"
            placeholder="Cari nama atau kategori produk..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="min-w-[220px] flex-1 rounded-xl border border-[#D9C3A3] bg-white px-3.5 py-2 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
          />
          <select
            aria-label="Filter status produk"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as StatusFilter)
            }
            className="rounded-xl border border-[#D9C3A3] bg-white px-3.5 py-2 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
          >
            <option value="all">Semua status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </select>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="rounded-xl bg-[#4A2E1B] px-4 py-2 text-sm font-semibold text-[#FBF5EC] transition-colors hover:bg-[#3A2314]"
        >
          Tambah produk
        </button>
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
            Daftar Produk ({products.length})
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
                <th className="px-4 py-3">Harga Jual / kg</th>
                <th className="px-4 py-3">Harga Pokok / kg</th>
                <th className="px-4 py-3">Stok</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1E6D6]">
              {products.map((product) => (
                <tr key={product.id} className="hover:bg-[#FDF8F0]">
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      {product.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={product.photoUrl}
                          alt={product.name}
                          onError={(event) => {
                            const img = event.currentTarget;
                            if (img.dataset.fallbackApplied) return;
                            img.dataset.fallbackApplied = "1";
                            img.src = "/products/telur-placeholder.svg";
                          }}
                          className="h-10 w-10 rounded-lg border border-[#E5D5BE] object-cover"
                        />
                      ) : (
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#4A2E1B]"
                          aria-hidden="true"
                        >
                          <svg viewBox="0 0 64 64" className="h-6 w-6">
                            <path
                              d="M32 10C21.5 10 14 26 14 38.5C14 49 22 55 32 55C42 55 50 49 50 38.5C50 26 42.5 10 32 10Z"
                              fill="#F5E6CC"
                            />
                          </svg>
                        </span>
                      )}
                      <div>
                        <p className="font-semibold text-[#3B2415]">
                          {product.name}
                        </p>
                        <p className="text-xs text-[#7A5436]">
                          {[product.category, product.description]
                            .filter(Boolean)
                            .join(" · ") || "Tanpa keterangan"}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 font-medium text-[#3B2415]">
                    {quickPriceEdit?.productId === product.id ? (
                      <div className="space-y-1">
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label={`Harga jual cepat ${product.name}`}
                          value={quickPriceEdit.pricePerKg}
                          disabled={quickPriceBusy}
                          onChange={(e) =>
                            setQuickPriceEdit({
                              ...quickPriceEdit,
                              pricePerKg: e.target.value,
                            })
                          }
                          className="w-28 rounded-lg border border-[#CBB18D] bg-white px-2.5 py-1 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
                        />
                        {quickPriceError ? (
                          <p className="max-w-[220px] text-xs font-normal text-red-700">
                            {quickPriceError}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      formatRupiah(product.pricePerKg)
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-[#5C3D26]">
                    {quickPriceEdit?.productId === product.id ? (
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Harga pokok cepat ${product.name}`}
                        value={quickPriceEdit.costPerKg}
                        disabled={quickPriceBusy}
                        onChange={(e) =>
                          setQuickPriceEdit({
                            ...quickPriceEdit,
                            costPerKg: e.target.value,
                          })
                        }
                        className="w-28 rounded-lg border border-[#CBB18D] bg-white px-2.5 py-1 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
                      />
                    ) : (
                      formatRupiah(product.costPerKg)
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-medium text-[#3B2415]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{formatKg(product.qtyKg)}</span>
                      {isLowStock(product, globalThresholdKg) ? (
                        <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                          Stok sedikit
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        product.isActive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-stone-200 text-stone-700"
                      }`}
                    >
                      {product.isActive ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex justify-end gap-2">
                      {quickPriceEdit?.productId === product.id ? (
                        <>
                          <button
                            type="button"
                            disabled={quickPriceBusy}
                            onClick={() => void saveQuickPriceEdit(product)}
                            className="rounded-lg bg-[#4A2E1B] px-3 py-1.5 text-xs font-semibold text-[#FBF5EC] hover:bg-[#3A2314] disabled:opacity-60"
                          >
                            {quickPriceBusy ? "Menyimpan..." : "Simpan"}
                          </button>
                          <button
                            type="button"
                            disabled={quickPriceBusy}
                            onClick={cancelQuickPriceEdit}
                            className="rounded-lg border border-[#CBB18D] bg-white px-3 py-1.5 text-xs font-semibold text-[#4A2E1B] hover:bg-[#F3E6D3]"
                          >
                            Batal
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startQuickPriceEdit(product)}
                            className="rounded-lg border border-[#CBB18D] bg-white px-3 py-1.5 text-xs font-semibold text-[#4A2E1B] hover:bg-[#F3E6D3]"
                          >
                            Ubah harga
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(product)}
                            className="rounded-lg border border-[#CBB18D] bg-white px-3 py-1.5 text-xs font-semibold text-[#4A2E1B] hover:bg-[#F3E6D3]"
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            disabled={!product.isActive}
                            onClick={() =>
                              setConfirmAction({ kind: "deactivate", product })
                            }
                            className="rounded-lg border border-[#CBB18D] bg-white px-3 py-1.5 text-xs font-semibold text-[#6B4A31] hover:bg-[#F3E6D3] disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            Nonaktifkan
                          </button>
                          {product.canDelete ? (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmAction({ kind: "delete", product })
                              }
                              className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                            >
                              Hapus
                            </button>
                          ) : null}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {products.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-8 text-center text-sm text-[#7A5436]"
                  >
                    Tidak ada produk yang cocok dengan pencarian atau filter.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {editorMode ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={
            editorMode.kind === "create" ? "Tambah produk" : "Ubah produk"
          }
        >
          <div className="w-full max-w-lg rounded-3xl border border-[#E5D5BE] bg-[#FFFDF9] p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#EFE3D0] pb-3">
              <h2 className="text-lg font-bold text-[#4A2E1B]">
                {editorMode.kind === "create"
                  ? "Tambah Produk Baru"
                  : `Ubah Produk: ${editorMode.product.name}`}
              </h2>
              <button
                type="button"
                onClick={closeEditor}
                className="rounded-lg px-2 py-1 text-lg text-[#7A5436] hover:bg-[#F3E6D3]"
                aria-label="Tutup"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="product-name"
                  className="block text-sm font-medium text-[#4A2E1B]"
                >
                  Nama produk <span className="text-red-700">*</span>
                </label>
                <input
                  id="product-name"
                  name="name"
                  type="text"
                  value={formValues.name}
                  onChange={(e) =>
                    setFormValues({ ...formValues, name: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#D9C3A3] bg-white px-3.5 py-2 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
                />
                {fieldErrors.name ? (
                  <p className="mt-1 text-xs text-red-700">{fieldErrors.name}</p>
                ) : null}
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="product-price"
                    className="block text-sm font-medium text-[#4A2E1B]"
                  >
                    Harga jual per kg (Rp) <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="product-price"
                    name="pricePerKg"
                    type="text"
                    inputMode="numeric"
                    placeholder="30000"
                    value={formValues.pricePerKg}
                    onChange={(e) =>
                      setFormValues({ ...formValues, pricePerKg: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#D9C3A3] bg-white px-3.5 py-2 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
                  />
                  {fieldErrors.pricePerKg ? (
                    <p className="mt-1 text-xs text-red-700">
                      {fieldErrors.pricePerKg}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="product-cost"
                    className="block text-sm font-medium text-[#4A2E1B]"
                  >
                    Harga pokok per kg (Rp) <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="product-cost"
                    name="costPerKg"
                    type="text"
                    inputMode="numeric"
                    placeholder="24000"
                    value={formValues.costPerKg}
                    onChange={(e) =>
                      setFormValues({ ...formValues, costPerKg: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#D9C3A3] bg-white px-3.5 py-2 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
                  />
                  {fieldErrors.costPerKg ? (
                    <p className="mt-1 text-xs text-red-700">
                      {fieldErrors.costPerKg}
                    </p>
                  ) : null}
                </div>
              </div>

              {editorMode.kind === "create" ? (
                <div>
                  <label
                    htmlFor="product-stock"
                    className="block text-sm font-medium text-[#4A2E1B]"
                  >
                    Stok awal (kg) <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="product-stock"
                    name="initialStockKg"
                    type="text"
                    inputMode="decimal"
                    placeholder="1,5"
                    value={formValues.initialStockKg}
                    onChange={(e) =>
                      setFormValues({
                        ...formValues,
                        initialStockKg: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-[#D9C3A3] bg-white px-3.5 py-2 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
                  />
                  {fieldErrors.initialStockKg ? (
                    <p className="mt-1 text-xs text-red-700">
                      {fieldErrors.initialStockKg}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    id="product-active"
                    type="checkbox"
                    checked={formValues.isActive}
                    onChange={(e) =>
                      setFormValues({ ...formValues, isActive: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#4A2E1B]"
                  />
                  <label
                    htmlFor="product-active"
                    className="text-sm text-[#4A2E1B]"
                  >
                    Produk aktif tampil di toko dan kasir
                  </label>
                </div>
              )}

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="product-category"
                    className="block text-sm font-medium text-[#4A2E1B]"
                  >
                    Kategori (opsional)
                  </label>
                  <input
                    id="product-category"
                    name="category"
                    type="text"
                    value={formValues.category}
                    onChange={(e) =>
                      setFormValues({ ...formValues, category: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#D9C3A3] bg-white px-3.5 py-2 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
                  />
                  {fieldErrors.category ? (
                    <p className="mt-1 text-xs text-red-700">
                      {fieldErrors.category}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="product-photo"
                    className="block text-sm font-medium text-[#4A2E1B]"
                  >
                    Foto utama (opsional)
                  </label>
                  <input
                    id="product-photo"
                    name="photoUrl"
                    type="text"
                    placeholder="/products/telur-1kg.jpg"
                    value={formValues.photoUrl}
                    onChange={(e) =>
                      setFormValues({ ...formValues, photoUrl: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-[#D9C3A3] bg-white px-3.5 py-2 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
                  />
                  <p className="mt-1 text-xs text-[#7A5436]">
                    Isi dengan jalur foto di folder public, mis. /products/telur-1kg.jpg
                  </p>
                  {fieldErrors.photoUrl ? (
                    <p className="mt-1 text-xs text-red-700">
                      {fieldErrors.photoUrl}
                    </p>
                  ) : null}
                </div>
              </div>

              <div>
                <label
                  htmlFor="product-description"
                  className="block text-sm font-medium text-[#4A2E1B]"
                >
                  Deskripsi (opsional)
                </label>
                <textarea
                  id="product-description"
                  name="description"
                  rows={2}
                  value={formValues.description}
                  onChange={(e) =>
                    setFormValues({ ...formValues, description: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#D9C3A3] bg-white px-3.5 py-2 text-sm text-[#3B2415] outline-none focus:border-[#4A2E1B]"
                />
                {fieldErrors.description ? (
                  <p className="mt-1 text-xs text-red-700">
                    {fieldErrors.description}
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
                  onClick={closeEditor}
                  disabled={submitting}
                  className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] hover:bg-[#F3E6D3]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#4A2E1B] px-4 py-2 text-sm font-semibold text-[#FBF5EC] hover:bg-[#3A2314] disabled:opacity-60"
                >
                  {submitting ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {confirmAction ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi tindakan produk"
        >
          <div className="w-full max-w-md rounded-3xl border border-[#E5D5BE] bg-[#FFFDF9] p-6 shadow-xl">
            <h2 className="text-lg font-bold text-[#4A2E1B]">
              {confirmAction.kind === "deactivate"
                ? "Nonaktifkan produk?"
                : "Hapus produk?"}
            </h2>
            <p className="mt-2 text-sm text-[#5C3D26]">
              {confirmAction.kind === "deactivate"
                ? `Produk "${confirmAction.product.name}" akan disembunyikan dari kasir dan toko, tetapi riwayat tetap tersimpan.`
                : `Produk "${confirmAction.product.name}" belum memiliki riwayat transaksi atau pergerakan stok dan akan dihapus permanen. Lanjutkan?`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmAction(null)}
                className="rounded-xl border border-[#CBB18D] bg-white px-4 py-2 text-sm font-semibold text-[#4A2E1B] hover:bg-[#F3E6D3]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConfirmAction}
                className={`rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${
                  confirmAction.kind === "delete"
                    ? "bg-red-700 hover:bg-red-800"
                    : "bg-[#4A2E1B] hover:bg-[#3A2314]"
                }`}
              >
                {actionBusy
                  ? "Memproses..."
                  : confirmAction.kind === "deactivate"
                    ? "Ya, nonaktifkan"
                    : "Ya, hapus"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
