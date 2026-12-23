"use client";

import Decimal from "decimal.js";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatKgValue } from "@/lib/format";
import { MIN_ONLINE_QTY_KG, type OnlineCartItem } from "@/lib/online-cart";
import {
  type CatalogSyncProduct,
  syncCartWithServerCatalog,
} from "@/lib/online-cart-client";
import type { PaymentMethod } from "@/lib/payment-methods";

export type CartItemAvailability =
  | { kind: "ok"; availableQtyKg: string; message: null }
  | { kind: "unavailable"; availableQtyKg: "0.00"; message: string }
  | { kind: "out_of_stock"; availableQtyKg: string; message: string }
  | { kind: "insufficient_stock"; availableQtyKg: string; message: string };

export function useCatalogSync(items: OnlineCartItem[], cartReady: boolean) {
  const [catalogProducts, setCatalogProducts] = useState<CatalogSyncProduct[] | null>(
    null,
  );
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [syncState, setSyncState] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [priceUpdatedNotice, setPriceUpdatedNotice] = useState(false);

  const loadCatalog = useCallback(async () => {
    setSyncState("loading");
    try {
      const response = await fetch("/api/v1/catalog", {
        method: "GET",
        cache: "no-store",
      });
      if (!response.ok) {
        setSyncState("error");
        return;
      }
      const data = (await response.json()) as {
        products?: CatalogSyncProduct[];
        paymentMethods?: PaymentMethod[];
      };
      if (
        !Array.isArray(data.products) ||
        !Array.isArray(data.paymentMethods)
      ) {
        setSyncState("error");
        return;
      }

      const { priceChanged } = syncCartWithServerCatalog(data.products);
      if (priceChanged) {
        setPriceUpdatedNotice(true);
      }
      setCatalogProducts(data.products);
      setPaymentMethods(data.paymentMethods);
      setSyncState("ready");
    } catch {
      setSyncState("error");
    }
  }, []);

  const hasCartItems = items.length > 0;

  useEffect(() => {
    if (!cartReady || !hasCartItems) {
      return;
    }
    const timer = window.setTimeout(() => {
      void loadCatalog();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [cartReady, hasCartItems, loadCatalog]);

  const effectiveSyncState =
    !cartReady || !hasCartItems ? "ready" : syncState;

  const availabilityByProductId = useMemo(() => {
    const map = new Map<string, CartItemAvailability>();
    if (!catalogProducts) return map;

    const catalogById = new Map(catalogProducts.map((p) => [p.id, p]));
    for (const item of items) {
      const live = catalogById.get(item.productId);
      if (!live) {
        map.set(item.productId, {
          kind: "unavailable",
          availableQtyKg: "0.00",
          message:
            "Produk ini sudah tidak tersedia. Hapus dari keranjang untuk melanjutkan.",
        });
        continue;
      }

      const liveStockDec = new Decimal(live.qtyKg);
      if (liveStockDec.lessThan(MIN_ONLINE_QTY_KG)) {
        map.set(item.productId, {
          kind: "out_of_stock",
          availableQtyKg: live.qtyKg,
          message:
            "Stok produk ini habis. Hapus dari keranjang untuk melanjutkan.",
        });
        continue;
      }

      if (new Decimal(item.qtyKg).greaterThan(liveStockDec)) {
        map.set(item.productId, {
          kind: "insufficient_stock",
          availableQtyKg: live.qtyKg,
          message: `Stok tersisa ${formatKgValue(live.qtyKg)} kg. Kurangi jumlah barang ini.`,
        });
        continue;
      }

      map.set(item.productId, {
        kind: "ok",
        availableQtyKg: live.qtyKg,
        message: null,
      });
    }

    return map;
  }, [catalogProducts, items]);

  const hasItemIssues = useMemo(() => {
    if (effectiveSyncState !== "ready") return items.length > 0;
    for (const item of items) {
      const status = availabilityByProductId.get(item.productId);
      if (!status || status.kind !== "ok") {
        return true;
      }
    }
    return false;
  }, [availabilityByProductId, effectiveSyncState, items]);

  return {
    syncState: effectiveSyncState,
    paymentMethods,
    priceUpdatedNotice,
    availabilityByProductId,
    hasItemIssues,
    reloadCatalog: loadCatalog,
  };
}
