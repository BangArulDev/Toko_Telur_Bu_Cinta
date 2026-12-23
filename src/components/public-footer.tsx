import { Brand } from "./brand";

export function PublicFooter() {
  return (
    <footer className="border-t border-line text-sm text-muted">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Brand />
        <p>Layanan antar wilayah sekitar Purwodadi</p>
      </div>
    </footer>
  );
}
