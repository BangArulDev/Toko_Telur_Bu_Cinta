# Tampilan Toko Telur Bu Cinta (Designer UI)

Folder ini berisi hasil kerja desainer UI: komponen React + CSS presentasi, tanpa backend, tanpa basis data, tanpa akun bawaan. Bisa dijalankan sendiri sebagai pratinjau Next.js tanpa mengganggu aplikasi utama.

## Menjalankan pratinjau

Dari dalam folder `design/`:

```sh
cd design
npm install
npm run dev
```

Buka http://localhost:3000. Jika port 3000 dipakai aplikasi utama, gunakan port lain: `npm run dev -- -p 3001`.

Untuk build produksi: `npm run build` lalu `npm start`.

## Halaman

| URL | Tampilan |
| --- | --- |
| `/login` | Login |
| `/admin/produk` | Produk admin (harga jual + harga pokok) |
| `/admin/stok` | Stok, restok/koreksi dengan alasan wajib, riwayat |
| `/kasir` | Kasir (uang diterima & kembalian, tanpa pilihan metode bayar) |
| `/laporan` | Laporan |
| `/` | Beranda toko |
| `/produk/telur-ayam` | Detail produk |
| `/keranjang` | Keranjang |
| `/checkout` | Checkout |
| `/pembayaran` | Pembayaran |
| `/lacak` | Lacak pesanan |

## Cakupan

- **M1** — login, daftar produk admin (harga jual & harga pokok), stok admin, modal restok/koreksi dengan alasan wajib, riwayat perubahan stok.
- **M2** — kasir, beranda toko, detail produk, keranjang, checkout, pembayaran, lacak pesanan, laporan. Semua halaman punya tata letak HP.
- Berat memakai kg dengan koma desimal. Kasir tidak menampilkan pilihan metode bayar.
- Seluruh teks bahasa Indonesia sederhana. Tidak ada teks internal, akun bawaan, atau gambar eksternal.

## Struktur berkas

- `src/ui/Admin.js`, `Shop.js`, `Sales.js`, `shared.js` — komponen presentasi.
- `src/ui/Preview.js` — pengendali pratinjau (state di memori, bukan logika bisnis).
- `src/ui/mock-data.js` — satu-satunya sumber data tiruan.
- `app/globals.css` — seluruh gaya.
- `app/page.js`, `app/[...slug]/page.js`, `app/layout.js` — pembungkus rute pratinjau.
- `PROJECT_MAP.md` — kontrak props & callback untuk integrasi backend.

## Integrasi ke aplikasi utama

Salin komponen dari `src/ui/` dan `app/globals.css` ke proyek utama. Komponen menerima data melalui props dan meneruskan aksi pengguna lewat callback (lihat `PROJECT_MAP.md`).

`Preview.js` hanya untuk demo; jangan dibawa ke produksi. Autentikasi, otorisasi, transaksi, pemeriksaan stok, dan pembayaran ditangani backend aplikasi utama. Nomor rekening di `mock-data.js` harus diganti data toko dari backend.
