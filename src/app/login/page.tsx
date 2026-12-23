import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { LoginForm } from "@/components/login-form";
import { getDefaultRedirectForRole } from "@/lib/auth";
import { getVerifiedStaffSession } from "@/lib/dal";

async function LoginGate() {
  const user = await getVerifiedStaffSession();
  if (user) {
    redirect(getDefaultRedirectForRole(user.role));
  }
  return <LoginForm />;
}

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-cream px-6 py-12">
      <div className="w-full max-w-md rounded-2xl border border-line bg-paper p-8">
        <Brand />
        <h1 className="mt-8 text-3xl font-serif font-medium text-primary">Masuk Staf</h1>

        <Suspense
          fallback={
            <p className="mt-6 text-sm text-muted">Memuat formulir...</p>
          }
        >
          <LoginGate />
        </Suspense>
      </div>
    </main>
  );
}
