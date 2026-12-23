"use client";

import { useEffect, useState } from "react";

const CHECK_INTERVAL_MS = 20_000;
export const ORDERS_CHANGED_EVENT = "toko-orders-changed";

let audio: AudioContext | null = null;

function playChime() {
  if (!audio || audio.state !== "running") return;
  for (const [frequency, delay] of [
    [880, 0],
    [1175, 0.18],
  ]) {
    const start = audio.currentTime + delay;
    const oscillator = audio.createOscillator();
    const volume = audio.createGain();
    oscillator.frequency.value = frequency;
    volume.gain.setValueAtTime(0.25, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
    oscillator.connect(volume).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.35);
  }
}

/** Jumlah pesanan yang menunggu, dengan bunyi singkat saat ada pesanan masuk. */
export function NewOrderBadge() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let latestOrderId: bigint | null = null;
    let stopped = false;

    const check = async () => {
      if (stopped) return;
      try {
        const response = await fetch("/api/v1/admin/orders/new", {
          cache: "no-store",
        });
        if (response.status === 401) {
          // Sesi habis: berhenti sampai admin masuk lagi
          stopped = true;
          setCount(0);
          return;
        }
        if (!response.ok) return;
        const data = (await response.json()) as {
          newCount: number;
          latestOrderId: string;
        };
        const newestId = BigInt(data.latestOrderId);
        if (latestOrderId !== null && newestId > latestOrderId) playChime();
        latestOrderId = newestId;
        setCount(data.newCount);
      } catch {
        // Jaringan terputus; dicoba lagi pada pemeriksaan berikutnya
      }
    };

    // Peramban hanya mengizinkan bunyi setelah halaman disentuh
    const unlockSound = () => {
      audio ??= new AudioContext();
      void audio.resume();
    };

    void check();
    // Tetap berjalan saat tab tidak dilihat, karena justru saat itu bunyi berguna
    const timer = window.setInterval(check, CHECK_INTERVAL_MS);
    window.addEventListener(ORDERS_CHANGED_EVENT, check);
    window.addEventListener("pointerdown", unlockSound);
    window.addEventListener("keydown", unlockSound);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener(ORDERS_CHANGED_EVENT, check);
      window.removeEventListener("pointerdown", unlockSound);
      window.removeEventListener("keydown", unlockSound);
    };
  }, []);

  if (count === 0) return null;
  return (
    <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1.5 py-0.5 text-[11px] leading-none font-bold text-white tabular-nums">
      {count > 99 ? "99+" : count}
      <span className="sr-only"> pesanan baru</span>
    </span>
  );
}
