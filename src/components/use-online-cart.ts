"use client";

import { useEffect, useState } from "react";
import { type OnlineCartItem } from "@/lib/online-cart";
import {
  CART_UPDATED_EVENT,
  readCartFromStorage,
} from "@/lib/online-cart-client";

export function useOnlineCart() {
  const [items, setItems] = useState<OnlineCartItem[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => {
      setItems(readCartFromStorage());
      setReady(true);
    };

    sync();

    const handleStorage = () => sync();
    window.addEventListener(CART_UPDATED_EVENT, handleStorage);
    window.addEventListener("storage", handleStorage);

    return () => {
      window.removeEventListener(CART_UPDATED_EVENT, handleStorage);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  return { items, ready };
}
