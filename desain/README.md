# Tampilan Toko Telur Bu Cinta

Komponen React dan CSS untuk diintegrasikan ke aplikasi Next.js milik pengembang backend. Tidak ada API, basis data, autentikasi, akun bawaan, atau penyimpanan data. Next.js yang sudah ada digunakan untuk menjalankan pratinjau.

## Cakupan

- Kasir: daftar produk, keranjang, total, uang bayar, kembalian, dan tombol Proses. Berat memakai kg dengan koma desimal. Tanpa pilihan metode bayar. Di tablet (768–1100 px) daftar produk di kiri dan keranjang di kanan; di HP keduanya menumpuk.
- Website pelanggan: beranda, katalog, detail produk, keranjang, checkout (ambil di toko atau antar), pembayaran (bayar di tempat atau transfer), dan lacak pesanan dengan nomor pesanan dan nomor telepon.
- Laporan: rincian transaksi, laba kotor, diagram harian dan bulanan (CSS), dan tombol Unduh Excel (CSV).
- Berat minimum 0,25 kg pada detail produk, keranjang, dan kasir.

## Menjalankan pratinjau

Gunakan Node.js yang mendukung Next.js 16 (minimal 20.9) dan npm:

```sh
npm ci
npm run dev
```

Buka http://localhost:3000. Untuk build: `npm run build`; untuk menjalankan hasilnya: `npm start`.

## Halaman

| URL | Tampilan |
| --- | --- |
| `/` | Beranda toko |
| `/katalog` | Katalog |
| `/produk/telur-ayam` | Detail produk |
| `/keranjang` | Keranjang |
| `/checkout` | Checkout |
| `/pembayaran` | Pembayaran |
| `/lacak` | Lacak pesanan |
| `/kasir` | Kasir |
| `/laporan` | Laporan |

## Integrasi

Ambil komponen `src/ui/Shop.js`, `Sales.js`, `shared.js`, dan gaya `app/globals.css`. Komponen menerima data melalui props dan meneruskan tindakan pengguna melalui callback. Rincian kontrak terdapat di [PROJECT_MAP.md](PROJECT_MAP.md).

`src/ui/mock-data.js` adalah satu-satunya sumber data tiruan. `Preview.js` mengatur perubahan sementara di memori agar alur dapat ditinjau; pengendali ini bukan implementasi bisnis dan tidak perlu dibawa ke aplikasi produksi. Penyegaran halaman mengembalikan data awal.

Ilustrasi telur dibuat dengan CSS lokal; tidak ada layanan gambar atau font eksternal. Nomor rekening dalam data tiruan harus diganti dengan data toko dari backend.

## Penyerahan

Sumber disiapkan untuk repo/cabang GitHub. URL repo, akses, dan cabang tujuan belum tersedia.
