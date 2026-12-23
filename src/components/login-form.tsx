"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function LoginForm() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setSubmitting(true);

    try {
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        setErrorMessage(
          data?.error?.message || "Nama pengguna atau kata sandi salah",
        );
        return;
      }

      const target = data?.redirectTo === "/admin" ? "/admin" : "/kasir";
      router.replace(target);
      router.refresh();
    } catch {
      setErrorMessage("Gagal terhubung ke server. Silakan coba kembali.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-4">
      <div>
        <label
          htmlFor="username"
          className="block text-sm font-medium text-primary"
        >
          Nama pengguna
        </label>
        <input
          id="username"
          name="username"
          type="text"
          autoComplete="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          required
          className="mt-1.5 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-primary"
        />
      </div>

      <div>
        <label
          htmlFor="password"
          className="block text-sm font-medium text-primary"
        >
          Kata sandi
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          className="mt-1.5 w-full rounded-md border border-edge bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-primary"
        />
      </div>

      {errorMessage ? (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
        >
          {errorMessage}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-cream transition-colors hover:bg-primary-hover disabled:opacity-60"
      >
        {submitting ? "Memproses..." : "Masuk"}
      </button>
    </form>
  );
}
