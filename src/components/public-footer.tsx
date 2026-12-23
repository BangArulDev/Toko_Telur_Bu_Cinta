import Link from "next/link";
import { Brand } from "./brand";

export function PublicFooter() {
  return (
    <footer className="border-t border-line text-sm text-muted">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Brand />
        <Link
          href="/lacak"
          className="font-semibold text-primary underline underline-offset-2"
        >
          Lacak pesanan
        </Link>
        <p>Layanan antar wilayah sekitar Purwodadi</p>
      </div>
    </footer>
  );
}
