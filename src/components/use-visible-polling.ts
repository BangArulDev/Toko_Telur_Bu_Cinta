"use client";

import { useEffect, useRef } from "react";

/** Perubahan stok harus tampil paling lama 5 detik (SRS NFR-P-06). */
export const STOCK_REFRESH_MS = 4000;
const IDLE_LIMIT_MS = 5 * 60 * 1000;

/**
 * Menjalankan `callback` berkala hanya selama halaman terlihat dan masih dipakai,
 * supaya tab yang ditinggalkan tidak terus membebani server dan database.
 */
export function useVisiblePolling(callback: () => void, intervalMs: number) {
  const callbackRef = useRef(callback);
  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    let lastActiveMs = Date.now();

    const isIdle = () => Date.now() - lastActiveMs > IDLE_LIMIT_MS;
    const tick = () => {
      if (!document.hidden && !isIdle()) callbackRef.current();
    };
    const markActive = () => {
      const wasIdle = isIdle();
      lastActiveMs = Date.now();
      if (wasIdle) tick();
    };
    const handleVisibility = () => {
      if (document.hidden) return;
      lastActiveMs = Date.now();
      tick();
    };

    const timer = window.setInterval(tick, intervalMs);
    const activityEvents = ["pointerdown", "keydown", "scroll"] as const;
    for (const name of activityEvents) {
      window.addEventListener(name, markActive, { passive: true });
    }
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(timer);
      for (const name of activityEvents) {
        window.removeEventListener(name, markActive);
      }
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [intervalMs]);
}
