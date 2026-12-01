export default function HomePage() {
  return (
    <div className="flex flex-1 flex-col bg-[#FBF5EC] text-[#3B2415]">
      <header className="border-b border-[#E5D5BE] bg-[#FFFDF9]">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <span
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#4A2E1B]"
              aria-hidden="true"
            >
              <svg viewBox="0 0 64 64" className="h-7 w-7">
                <path
                  d="M32 10C21.5 10 14 26 14 38.5C14 49 22 55 32 55C42 55 50 49 50 38.5C50 26 42.5 10 32 10Z"
                  fill="#F5E6CC"
                />
                <ellipse cx="26" cy="27" rx="4.5" ry="7.5" fill="#FFF8EE" opacity="0.7" />
              </svg>
            </span>
            <div>
              <p className="text-lg font-bold tracking-tight text-[#4A2E1B]">
                Toko Telur Bu Cinta
              </p>
              <p className="text-xs text-[#7A5436]">Telur segar setiap hari</p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        <div className="w-full max-w-xl rounded-3xl border border-[#E5D5BE] bg-[#FFFDF9] p-8 shadow-sm sm:p-12">
          <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-2xl bg-[#4A2E1B]">
            <svg viewBox="0 0 64 64" className="h-14 w-14" aria-hidden="true">
              <path
                d="M32 8C20 8 12 26 12 40C12 51 20.5 57 32 57C43.5 57 52 51 52 40C52 26 44 8 32 8Z"
                fill="#F5E6CC"
              />
              <ellipse cx="25.5" cy="26" rx="5" ry="8.5" fill="#FFF9F0" opacity="0.75" />
            </svg>
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-[#4A2E1B] sm:text-4xl">
            Selamat Datang di Toko Telur Bu Cinta
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[#6B4A31]">
            Kami menyediakan telur segar pilihan dalam ukuran kemasan seperempat kilogram
            hingga lima kilogram untuk kebutuhan rumah tangga maupun usaha Anda.
          </p>

          <div className="mt-8 rounded-2xl border border-[#EADBC5] bg-[#FBF5EC] px-5 py-4 text-sm text-[#5C3D26]">
            Etalase belanja online dan daftar harga terbaru sedang kami siapkan.
            Silakan kembali lagi sebentar lagi atau pasang aplikasi ini di layar utama
            perangkat Anda.
          </div>
        </div>
      </main>

      <footer className="border-t border-[#E5D5BE] bg-[#FFFDF9] py-5 text-center text-xs text-[#7A5436]">
        Toko Telur Bu Cinta
      </footer>
    </div>
  );
}
