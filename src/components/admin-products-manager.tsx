"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { formatKg, formatRupiah } from "@/lib/format";
import { isLowStock } from "@/lib/low-stock";
import type { AdminProductDto } from "@/lib/products";
import { resizePhoto } from "@/lib/resize-photo";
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
  const [newPhoto, setNewPhoto] = useState<{ blob: Blob; previewUrl: string } | null>(
    null,
  );
  const [photoBusy, setPhotoBusy] = useState(false);

  useEffect(() => {
    if (!newPhoto) return;
    return () => URL.revokeObjectURL(newPhoto.previewUrl);
  }, [newPhoto]);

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
    setNewPhoto(null);
    setFieldErrors({});
    setFormError("");
  }

  function openEditModal(product: AdminProductDto) {
    setEditorMode({ kind: "edit", product });
    setFormValues(toFormValues(product));
    setNewPhoto(null);
    setFieldErrors({});
    setFormError("");
  }

  function closeEditor() {
    if (submitting) return;
    setEditorMode(null);
    setFieldErrors({});
    setFormError("");
  }

  async function handlePhotoPicked(file: File | undefined) {
    if (!file) return;
    setPhotoBusy(true);
    const blob = await resizePhoto(file);
    setPhotoBusy(false);
    if (!blob) {
      setFieldErrors((prev) => ({
        ...prev,
        photoUrl: "Foto tidak dapat dibaca. Pilih foto JPG atau PNG.",
      }));
      return;
    }
    setFieldErrors((prev) => ({ ...prev, photoUrl: "" }));
    setNewPhoto({ blob, previewUrl: URL.createObjectURL(blob) });
  }

  async function uploadPhoto(productId: string, blob: Blob): Promise<boolean> {
    try {
      const response = await fetch(`/api/v1/products/${productId}/photo`, {
        method: "PUT",
        headers: { "Content-Type": "image/jpeg" },
        body: blob,
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editorMode || photoBusy || submitting) return;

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

      const photoSaved =
        !newPhoto || (await uploadPhoto(data?.item?.id ?? "", newPhoto.blob));

      setEditorMode(null);
      setNotice(
        photoSaved
          ? {
              type: "ok",
              text:
                editorMode.kind === "create"
                  ? "Produk baru berhasil ditambahkan."
                  : "Perubahan produk berhasil disimpan.",
            }
          : {
              type: "err",
              text: "Produk tersimpan, tetapi fotonya gagal diunggah. Buka Ubah produk lalu coba lagi.",
            },
      );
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
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper p-4">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <input
            type="search"
            aria-label="Cari produk"
            placeholder="Cari nama atau kategori produk..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            className="min-w-[220px] flex-1 rounded-md border border-edge bg-white px-3.5 py-2 text-sm text-ink outline-none focus:border-primary"
          />
          <select
            aria-label="Filter status produk"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as StatusFilter)
            }
            className="rounded-md border border-edge bg-white px-3.5 py-2 text-sm text-ink outline-none focus:border-primary"
          >
            <option value="all">Semua status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </select>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-cream transition-colors hover:bg-primary-hover"
        >
          Tambah produk
        </button>
      </section>

      {notice ? (
        <div
          role="status"
          className={`flex items-center justify-between rounded-md border px-4 py-3 text-sm ${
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

      <section className="overflow-hidden rounded-xl border border-line bg-paper">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="text-lg font-serif font-medium text-primary">
            Daftar Produk ({products.length})
          </h2>
          {loadingList ? (
            <span className="text-xs text-muted">Memuat...</span>
          ) : null}
        </div>

        <div className="overflow-x-auto">
          <table className="block w-full text-left text-sm xl:table">
            <thead className="hidden border-b border-line bg-tint text-xs font-semibold text-muted xl:table-header-group">
              <tr>
                <th className="min-w-52 px-5 py-3">Produk</th>
                <th className="px-4 py-3">Harga Jual / kg</th>
                <th className="px-4 py-3">Harga Pokok / kg</th>
                <th className="px-4 py-3">Stok</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="block divide-y divide-line xl:table-row-group">
              {products.map((product) => (
                <tr key={product.id} className="flex flex-wrap items-center gap-x-5 gap-y-2.5 px-5 py-4 hover:bg-tint xl:table-row">
                  <td className="w-full xl:w-auto xl:px-5 xl:py-3.5">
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
                          className="h-10 w-10 rounded-md border border-line object-cover"
                        />
                      ) : (
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary"
                          aria-hidden="true"
                        >
                          <svg viewBox="0 0 64 64" className="h-6 w-6">
                            <path
                              d="M32 10C21.5 10 14 26 14 38.5C14 49 22 55 32 55C42 55 50 49 50 38.5C50 26 42.5 10 32 10Z"
                              fill="#EAD4AB"
                            />
                          </svg>
                        </span>
                      )}
                      <div>
                        <p className="font-semibold text-ink">
                          {product.name}
                        </p>
                        <p className="text-xs text-muted">
                          {[product.category, product.description]
                            .filter(Boolean)
                            .join(" · ") || "Tanpa keterangan"}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="xl:px-4 xl:py-3.5 font-medium text-ink">
                    <span className="mr-1 text-xs font-normal text-muted xl:hidden">Jual</span>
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
                          className="w-28 rounded-md border border-edge bg-white px-2.5 py-1 text-sm text-ink outline-none focus:border-primary"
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
                  <td className="xl:px-4 xl:py-3.5 text-soft">
                    <span className="mr-1 text-xs font-normal text-muted xl:hidden">Pokok</span>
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
                        className="w-28 rounded-md border border-edge bg-white px-2.5 py-1 text-sm text-ink outline-none focus:border-primary"
                      />
                    ) : (
                      formatRupiah(product.costPerKg)
                    )}
                  </td>
                  <td className="xl:px-4 xl:py-3.5 font-medium text-ink">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>
                        <span className="mr-1 text-xs font-normal text-muted xl:hidden">Stok</span>
                        {formatKg(product.qtyKg)}
                      </span>
                      {isLowStock(product, globalThresholdKg) ? (
                        <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                          Stok sedikit
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="xl:px-4 xl:py-3.5">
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
                  <td className="w-full xl:w-auto xl:px-5 xl:py-3.5">
                    <div className="flex flex-wrap gap-2 xl:justify-end">
                      {quickPriceEdit?.productId === product.id ? (
                        <>
                          <button
                            type="button"
                            disabled={quickPriceBusy}
                            onClick={() => void saveQuickPriceEdit(product)}
                            className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-cream hover:bg-primary-hover disabled:opacity-60"
                          >
                            {quickPriceBusy ? "Menyimpan..." : "Simpan"}
                          </button>
                          <button
                            type="button"
                            disabled={quickPriceBusy}
                            onClick={cancelQuickPriceEdit}
                            className="rounded-md border border-edge bg-white px-3 py-1.5 text-xs font-semibold text-primary hover:bg-sage"
                          >
                            Batal
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startQuickPriceEdit(product)}
                            className="rounded-md border border-edge bg-white px-3 py-1.5 text-xs font-semibold text-primary hover:bg-sage"
                          >
                            Ubah harga
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(product)}
                            className="rounded-md border border-edge bg-white px-3 py-1.5 text-xs font-semibold text-primary hover:bg-sage"
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            disabled={!product.isActive}
                            onClick={() =>
                              setConfirmAction({ kind: "deactivate", product })
                            }
                            className="rounded-md border border-edge bg-white px-3 py-1.5 text-xs font-semibold text-muted hover:bg-sage disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            Nonaktifkan
                          </button>
                          {product.canDelete ? (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmAction({ kind: "delete", product })
                              }
                              className="rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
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
                <tr className="block xl:table-row">
                  <td
                    colSpan={6}
                    className="block xl:table-cell px-5 py-8 text-center text-sm text-muted"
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
          <div className="w-full max-w-lg rounded-2xl border border-line bg-paper p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="text-lg font-serif font-medium text-primary">
                {editorMode.kind === "create"
                  ? "Tambah Produk Baru"
                  : `Ubah Produk: ${editorMode.product.name}`}
              </h2>
              <button
                type="button"
                onClick={closeEditor}
                className="rounded-md px-2 py-1 text-lg text-muted hover:bg-sage"
                aria-label="Tutup"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="product-name"
                  className="block text-sm font-medium text-primary"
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
                  className="mt-1 w-full rounded-md border border-edge bg-white px-3.5 py-2 text-sm text-ink outline-none focus:border-primary"
                />
                {fieldErrors.name ? (
                  <p className="mt-1 text-xs text-red-700">{fieldErrors.name}</p>
                ) : null}
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="product-price"
                    className="block text-sm font-medium text-primary"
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
                    className="mt-1 w-full rounded-md border border-edge bg-white px-3.5 py-2 text-sm text-ink outline-none focus:border-primary"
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
                    className="block text-sm font-medium text-primary"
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
                    className="mt-1 w-full rounded-md border border-edge bg-white px-3.5 py-2 text-sm text-ink outline-none focus:border-primary"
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
                    className="block text-sm font-medium text-primary"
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
                    className="mt-1 w-full rounded-md border border-edge bg-white px-3.5 py-2 text-sm text-ink outline-none focus:border-primary"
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
                    className="h-4 w-4 accent-primary"
                  />
                  <label
                    htmlFor="product-active"
                    className="text-sm text-primary"
                  >
                    Produk aktif tampil di toko dan kasir
                  </label>
                </div>
              )}

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="product-category"
                    className="block text-sm font-medium text-primary"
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
                    className="mt-1 w-full rounded-md border border-edge bg-white px-3.5 py-2 text-sm text-ink outline-none focus:border-primary"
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
                    className="block text-sm font-medium text-primary"
                  >
                    Foto utama (opsional)
                  </label>
                  <div className="mt-1 flex items-center gap-3">
                    {newPhoto || formValues.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={newPhoto?.previewUrl ?? formValues.photoUrl}
                        alt="Pratinjau foto produk"
                        className="h-16 w-16 shrink-0 rounded-md border border-line object-cover"
                      />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <input
                        id="product-photo"
                        type="file"
                        accept="image/*"
                        disabled={photoBusy || submitting}
                        onChange={(e) => {
                          void handlePhotoPicked(e.target.files?.[0]);
                          e.target.value = "";
                        }}
                        className="block w-full text-xs text-muted file:mr-3 file:rounded-md file:border file:border-edge file:bg-white file:px-3 file:py-2 file:text-xs file:font-semibold file:text-primary"
                      />
                      {newPhoto || formValues.photoUrl ? (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => {
                            setNewPhoto(null);
                            setFormValues({ ...formValues, photoUrl: "" });
                          }}
                          className="mt-1.5 text-xs font-semibold text-danger underline"
                        >
                          Hapus foto
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {photoBusy
                      ? "Menyiapkan foto..."
                      : "Pilih dari galeri atau kamera. Ukurannya dikecilkan otomatis."}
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
                  className="block text-sm font-medium text-primary"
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
                  className="mt-1 w-full rounded-md border border-edge bg-white px-3.5 py-2 text-sm text-ink outline-none focus:border-primary"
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
                  className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
                >
                  {formError}
                </p>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeEditor}
                  disabled={submitting}
                  className="rounded-md border border-edge bg-white px-4 py-2 text-sm font-semibold text-primary hover:bg-sage"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-cream hover:bg-primary-hover disabled:opacity-60"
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
          <div className="w-full max-w-md rounded-2xl border border-line bg-paper p-6 shadow-xl">
            <h2 className="text-lg font-serif font-medium text-primary">
              {confirmAction.kind === "deactivate"
                ? "Nonaktifkan produk?"
                : "Hapus produk?"}
            </h2>
            <p className="mt-2 text-sm text-soft">
              {confirmAction.kind === "deactivate"
                ? `Produk "${confirmAction.product.name}" akan disembunyikan dari kasir dan toko, tetapi riwayat tetap tersimpan.`
                : `Produk "${confirmAction.product.name}" belum memiliki riwayat transaksi atau pergerakan stok dan akan dihapus permanen. Lanjutkan?`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setConfirmAction(null)}
                className="rounded-md border border-edge bg-white px-4 py-2 text-sm font-semibold text-primary hover:bg-sage"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleConfirmAction}
                className={`rounded-md px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${
                  confirmAction.kind === "delete"
                    ? "bg-red-700 hover:bg-red-800"
                    : "bg-primary hover:bg-primary-hover"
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
