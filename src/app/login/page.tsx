import { Suspense } from "react";
import { redirect } from "next/navigation";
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
    <main className="flex flex-1 items-center justify-center bg-[#FBF5EC] px-6 py-12">
      <div className="w-full max-w-md rounded-3xl border border-[#E5D5BE] bg-[#FFFDF9] p-8 shadow-sm">
        <h1 className="text-2xl font-bold text-[#4A2E1B]">Masuk Staf</h1>
        <p className="mt-1 text-sm text-[#7A5436]">
          Toko Telur Bu Cinta
        </p>

        <Suspense
          fallback={
            <p className="mt-6 text-sm text-[#7A5436]">Memuat formulir...</p>
          }
        >
          <LoginGate />
        </Suspense>
      </div>
    </main>
  );
}
