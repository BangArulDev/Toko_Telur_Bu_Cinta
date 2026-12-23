"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function LogoutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    try {
      await fetch("/api/v1/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loading}
      className="rounded-md px-3 py-2.5 text-left text-xs text-muted transition-colors hover:bg-sage hover:text-primary disabled:opacity-60 lg:px-4 lg:text-sm"
    >
      {loading ? "Keluar..." : "Keluar"}
    </button>
  );
}
