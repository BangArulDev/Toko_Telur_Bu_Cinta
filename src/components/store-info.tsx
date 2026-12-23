import { getAdminStoreSettings } from "@/lib/admin-settings";

export async function StoreInfo() {
  const { storeAddress, storePhone, openingHours } = await getAdminStoreSettings();
  const entries = [
    ["Alamat", storeAddress],
    ["Jam buka", openingHours],
    ["Telepon", storePhone],
  ].filter(([, value]) => value);
  if (entries.length === 0) return null;

  return (
    <section
      aria-label="Informasi toko"
      className="mx-auto w-full max-w-6xl px-4 pb-10 sm:px-6 md:pb-14"
    >
      <div className="rounded-xl border border-line bg-paper p-5 sm:p-6">
        <h2 className="font-serif text-2xl font-medium text-primary">
          Kunjungi toko kami
        </h2>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
          {entries.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs font-semibold text-muted">{label}</dt>
              <dd className="mt-1 whitespace-pre-line break-words text-ink">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
