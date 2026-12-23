# Audit Akhir — Toko Telur Bu Cinta

- Tanggal audit: 22 Desember 2026
- Proyek: `C:\proyek\toko-bu-cinta` (Next.js 16.4.6 App Router, Prisma 7 + `@prisma/adapter-pg`, PostgreSQL/Neon)
- HEAD saat audit: `e3bd910` pada `main`; remote `origin` = `https://github.com/BangArulDev/Toko_Telur_Bu_Cinta.git`
- Sifat audit: kode aplikasi tidak diubah dan tidak ada commit/push; satu-satunya berkas yang diperbarui adalah laporan ini. Isi `.env*` tidak dibaca atau dicetak.
- Acuan: `docs/KONTEKS.md`; BRD v2.2; SRS v2.2 (24 November 2026); SAD v1.2; draf Kriteria Penerimaan v0.2 (29 November 2026); Keputusan Bu Cinta 2 Desember 2026.
- Catatan dokumen: tidak ada SRS v2.3. Keputusan 2 Desember 2026 belum terdokumentasi dalam dokumen formal dan dalam audit ini diperlakukan sebagai keputusan stakeholder yang mengesampingkan AC yang bertentangan.

---

## 1. Ringkasan Eksekutif

### 1.1 Verifikasi otomatis

| Pemeriksaan | Hasil |
|---|---|
| `npm test` (`tsx --test tests/*.test.ts`) | **Lulus**: 59 tes, 0 gagal, 0 dibatalkan, 0 dilewati; 6 suite; 8 berkas tes; durasi 93,6 detik. Ada peringatan SSL `pg` dan `DeprecationWarning` `client.query()` re-entrant, bukan kegagalan. |
| Sisa data uji `ZZ-TEST-` | **Nol**: `products=0`, `transactions=0`, `online_orders=0`, `stock_movements=0`, `store_settings=0`. |
| `npm run lint` (`eslint`) | **Bersih**, tanpa error/peringatan. |
| `npm run build` (`next build`) | **Berhasil** pada Next.js 16.4.6. |
| `npm audit --json` | **7 kerentanan**: 6 high, 1 moderate, 0 critical. Tidak ada perbaikan non-breaking; lihat T-16. |
| Pemeriksaan rahasia/Git | Hanya `.env.example` yang terlacak di antara berkas env; tidak ditemukan kredensial literal, connection string, private key, atau secret hard-coded pada berkas terlacak/riwayat yang diperiksa. |

### 1.2 Ringkasan kesesuaian AC

Penghitungan per sub-AC draf v0.2 (total 114 sub-AC):

| Status | Jumlah |
|---|---:|
| ADA | 65 |
| SEBAGIAN | 13 |
| TIDAK ADA | 17 (termasuk AC-12.4b yang terblokir kebijakan pengembalian dana) |
| BELUM DIUJI | 10 (terutama AC-19 beban 50 permintaan dan AC-20 perangkat) |
| AC USANG, bukan cacat kode | 8 |
| Di luar cakupan MVP | 1 (AC-20.6 mode offline) |

**Kesimpulan:** fondasi teknis inti sehat dan teruji: autentikasi/RBAC, POS, stok atomik, transaksi kasir, pesanan online dasar, pengakuan penjualan, laporan, dan pembulatan `Decimal` bekerja. Namun aplikasi **belum memenuhi seluruh AC Wajib dan belum siap rilis penuh** karena masih ada celah fungsional Wajib terutama kedaluwarsa/pembatalan pelanggan, pelacakan publik, transisi pembatalan yang terlalu longgar, halaman detail produk, pengaturan metode/batas waktu pembayaran, dan beberapa butir tampilan/pelaporan. Tidak ditemukan temuan Fatal.

---

## 2. Dasar Penilaian dan Perlakuan Khusus

### 2.1 Keputusan Bu Cinta 2 Desember 2026

1. Hanya dua metode pembayaran: **Transfer Bank** dan **Bayar di Tempat (COD)**.
2. **Tanpa ongkos kirim**.
3. **Tanpa opsi Ambil di Toko**; semua pesanan online diantar.
4. **Checkout satu halaman** yang cukup meminta nama, nomor telepon, dan alamat.

AC yang bertentangan dengan keputusan tersebut ditandai **"AC USANG, bukan cacat kode"** dan tidak dihitung sebagai celah kode.

### 2.2 Skala prioritas SRS v2.2 dan status

- Prioritas: **W** = Wajib, **P** = Sebaiknya ada, **O** = Kalau sempat, **T** = Ditunda.
- Hanya gap dengan prioritas **W** atau **P** yang boleh berstatus **Tinggi**.
- Status bukti: **ADA** = sesuai AC; **SEBAGIAN** = sebagian terpenuhi; **TIDAK ADA** = belum dibangun; **AC USANG, bukan cacat kode**; **BELUM DIUJI** = memerlukan uji browser/beban/perangkat.

### 2.3 Batasan audit

- Tidak dilakukan pengujian browser end-to-end, uji perangkat Android/iPhone, uji responsif visual, uji kegunaan, atau uji beban 50 permintaan serentak.
- Pemeriksaan keamanan terbatas pada pembacaan kode, konfigurasi cookie/sesi, penelusuran rahasia, dan `npm audit`; tidak ada penetrasi atau pemindaian infrastruktur.
- Tidak ada berkas `.env*` yang dibaca; environment hanya dimuat oleh proses uji tanpa dicetak.

---

## 3. Peta Akses

### 3.1 Halaman

| Rute | Akses | Catatan |
|---|---|---|
| `/` | Publik | Beranda dan katalog; tanpa tautan staf |
| `/keranjang` | Publik | Keranjang (`localStorage`) |
| `/checkout` | Publik | Checkout tamu satu halaman |
| `/pesanan/diterima` | Publik | Konfirmasi dan instruksi pembayaran dari `sessionStorage` |
| `/login` | Publik | Login staf username/kata sandi |
| `/kasir`, `/kasir/riwayat`, `/kasir/struk/[trxNo]` | `cashier`, `admin` | POS, riwayat, struk |
| `/admin` | `admin` | Dasbor |
| `/admin/pesanan`, `/admin/produk`, `/admin/stok`, `/admin/laporan`, `/admin/pengaturan` | `admin` | Manajemen |
| `/produk/[id]` | — | **Tidak ada** (lihat T-04) |
| `/lacak` atau halaman pelacakan publik | — | **Tidak ada** (lihat T-02) |

`src/proxy.ts` melindungi `/kasir/:path*` dan `/admin/:path*`, mengarahkan pengunjung tanpa sesi ke `/login`, dan memperbarui cookie sliding. `src/lib/dal.ts` memeriksa peran di server. Kasir yang membuka halaman admin mendapat `<AdminForbidden />` tanpa data admin; status HTTP halaman adalah 200, sedangkan API admin mengembalikan 403. Tidak ada `sitemap.ts`/`robots.ts`; halaman yang ada tidak memuat tautan ke staf.

### 3.2 Rute API (`src/app/api/v1`)

| Rute | Metode | Akses | Catatan |
|---|---|---|---|
| `auth/login`, `auth/logout`, `auth/session` | POST/GET | Publik/sesi | Cookie `HttpOnly`, `SameSite=Lax`, `Secure` kondisional; tanpa rate-limit (FR-AUT-07 O) |
| `catalog`, `orders` | GET/POST | Publik | `catalog` `no-store`; `orders` memakai harga DB, batas ukuran body, honeypot, lock telepon |
| `kasir/status`, `admin/status` | GET | Staf | Pemeriksaan peran/status API, bukan status buka-tutup toko |
| `pos/products`, `pos/transactions` | GET/POST | `cashier`, `admin` | Pencarian produk dan transaksi POS |
| `products`, `products/[id]` | GET/POST/PATCH/DELETE | `admin` | Produk; nonaktifkan bila berriwayat |
| `stocks`, `stocks/[id]/set`, `restock`, `adjust`, `movements` | GET/POST | `admin` | Stok dan riwayat |
| `admin/orders` | GET | `admin` | Hanya parameter `status`; **tidak ada pencarian** |
| `admin/orders/[id]`, `.../action` | GET/POST | `admin` | Detail dan aksi status |
| `admin/settings` | GET/POST | `admin` | Profil toko, rekening, ambang stok; tanpa toggle metode/deadline |
| `reports`, `reports/export` | GET | `admin` | Laporan JSON dan Excel `.xlsx`; kasir ditolak 403 |

Tidak ada endpoint untuk kedaluwarsa otomatis, pembatalan oleh pelanggan, atau pelacakan publik.

---

## 4. Rahasia, Git, dan Aturan Keras

### 4.1 Rahasia dan Git

- Hanya `.env.example` yang terlacak; tidak ada `.env` nyata yang masuk Git. Pemeriksaan berkas dan riwayat tidak menemukan password, token, private key, atau connection string literal.
- `prisma/seed.ts` memakai bcrypt dan mengambil kata sandi dari environment tanpa fallback kata sandi bawaan.
- Pesan login gagal seragam: `"Nama pengguna atau kata sandi salah"` dan `"Tidak punya akses"` (`src/lib/auth.ts:7-11`).
- Kata sandi di-hash bcrypt cost 12 (`src/lib/auth.ts`); JWT memakai secret dari env; cookie sesi `HttpOnly`, `Secure` kondisional, `SameSite=Lax`.
- `git status --short` saat audit: `M package.json`, `M prisma/seed.ts`, `?? docs/AUDIT-AKHIR.md`, `?? scripts/`, `?? src/lib/demo-reset-core.ts`, `?? src/lib/seed-data.ts`, `?? tests/demo-reset.test.ts`. Perubahan tersebut adalah kondisi awal dan tidak diubah oleh audit; perlu diputuskan sebelum rilis agar kode yang diuji sama dengan yang di-deploy.

### 4.2 Kepatuhan aturan keras `docs/KONTEKS.md`

| Aturan | Status | Bukti/catatan |
|---|---|---|
| Uang/berat memakai `Decimal`, bukan floating-point | **Sebagian** | Transaksi, stok, dan laporan memakai `decimal.js`/`Prisma.Decimal`. Pelanggaran: `low_stock_threshold` disimpan `Number(...)` di `src/lib/admin-settings.ts:90` (T-12). |
| Pembulatan sekali pada total transaksi, setengah ke atas | **Patuh** | `src/lib/pos-calc.ts`, `src/lib/reports.ts`; tes K16 lulus. |
| Stok atomik dan tidak negatif | **Patuh** | `UPDATE ... WHERE qty_kg >= ...`/lock; tes konkurensi dua permintaan lulus; desain 50 permintaan belum diuji (T-14). |
| `cost_per_kg` wajib | **Patuh** | Validasi produk dan DB; kosong/negatif/huruf ditolak. |
| Produk berriwayat hanya dinonaktifkan | **Patuh (lebih ketat)** | Produk dengan riwayat/restok tidak dapat dihapus permanen; dinonaktifkan dan nama tetap untuk laporan. |
| Restok/koreksi wajib alasan dan `stock_movements` dalam satu transaksi | **Tidak sepenuhnya** | `restock`/`adjust` mewajibkan alasan. Namun "Atur Stok" memakai `DEFAULT_SET_STOCK_REASON = "Penyesuaian stok"` (`src/lib/validation/stock.ts:39`, `src/lib/stocks.ts:351`) dan UI menandai alasan opsional (T-06). |
| Peran dicek di server | **Patuh dengan catatan** | API 403; halaman admin untuk kasir 200 + `<AdminForbidden/>` tanpa data. |
| Tanpa akun/rahasia bawaan | **Patuh** | Seed memakai env; tidak ada kredensial hard-coded. |
| Tanpa gambar eksternal | **Patuh** | Foto memakai path lokal/fallback; tidak ada URL `http(s)` di komponen. |
| Tanpa tautan staf di halaman publik | **Patuh** | Kode dan tes; tidak ada sitemap. |
| Teks pengguna berbahasa Indonesia | **Patuh** | Pesan validasi, error, dan label UI berbahasa Indonesia. |
| Zona waktu `Asia/Jakarta` | **Patuh** | `src/lib/format.ts`, laporan, struk, tanggal penjualan; tes batas tengah malam WIB. |
| Tanpa data kartu/kredensial pembayaran | **Patuh** | Hanya `cod` dan `bank_transfer`; tidak ada field/kolom data kartu. |
| Tidak ada kebocoran error internal | **Patuh** | Pesan klien umum; detail tak terduga tidak dikirim sebagai stack trace. |

---

## 5. Matriks Kriteria Penerimaan (AC-01 s.d. AC-20)

### AC-01 — Login dan Hak Akses

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 01.1 Login benar masuk sesuai peran | ADA | W | Tes login; redirect admin `/admin`, kasir `/kasir`. |
| 01.2 Login salah ditolak, pesan sama | ADA | W | Tes; `src/lib/auth.ts`. |
| 01.3 Kasir membuka halaman/API admin | ADA (catatan) | W | Data tidak tampil; API 403; halaman merender `<AdminForbidden/>` dengan HTTP 200. |
| 01.4 Tanpa login diarahkan ke login | ADA | W | `src/proxy.ts`; tes. |
| 01.5 Publik tanpa tautan staf | ADA (catatan) | W | Tes; sitemap/robots tidak tersedia sehingga tidak diperiksa. |
| 01.6 Sesi berakhir setelah 60 menit tidak aktif | ADA | W | `SESSION_TTL_MINUTES` default; tes TTL; sliding cookie diperbarui saat aktif. |
| 01.7 Logout lalu tombol Back | ADA | W | Cookie dihapus; proxy menolak akses ulang; uji browser tombol Back tetap disarankan. |
| 01.8 Hash bcrypt/argon2, tidak di log | ADA | W | Bcrypt cost 12; tidak ditemukan password di log. |

### AC-02 — Transaksi Kasir

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 02.1 Layar kasir terpisah dari website/admin | ADA | W | Rute `/kasir` terpisah, tanpa menu admin. |
| 02.2 Tambah lewat daftar/pencarian nama | ADA | W | `src/components/kasir-pos.tsx:336-343`; API `pos/products`; daftar produk aktif. |
| 02.3 Kuantitas 0,25; 0,5; 2,25 via tombol | ADA | W | `kasir-pos.tsx:538-563`; total barang kg `kasir-pos.tsx:442-444,495`. |
| 02.4 16 kasus K01–K16 | ADA | W | Tes unit perhitungan POS; seluruhnya lulus. |
| 02.5 Bayar kurang | ADA | W | Kekurangan tampil, transaksi belum selesai; tes. |
| 02.6 Bayar cukup/lebih | ADA | W | Kembalian tampil, transaksi dapat selesai; tes. |
| 02.7 Simpan sebagai Kasir dengan snapshot | ADA | W | `transactions`/item menyimpan harga jual dan harga pokok saat transaksi; tes. |
| 02.8 Perubahan stok tampil di website ≤5 detik | SEBAGIAN | W | Data DB bersama dan halaman baru menampilkan stok baru, tetapi halaman publik yang sudah terbuka tidak memuat ulang/polling (`use-catalog-sync.ts:59-67`) (T-09). |
| 02.9 Gangguan di tengah transaksi | ADA | W | Transaksi DB atomik; tes rollback/konkurensi. |

### AC-03 — Penolakan Kuantitas Melebihi Stok

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 03.1 Kasir 8,25 kg P3 ditolak | ADA | W | Validasi stok; pesan menyebut sisa 8,00 kg; tes. |
| 03.2 Kasir tepat 8,00 kg diterima | ADA | W | Batas `<=` stok; tes batas. |
| 03.3 Website detail P1 20,25 ditolak | TIDAK ADA (terhalang AC-07) | W | Halaman detail belum ada; keranjang menolak penambahan > stok saat tambah, tetapi skenario detail tidak dapat dijalankan (T-04). |
| 03.4 Stok berubah sebelum simpan | ADA | W | Update atomik membaca stok terkunci dan mengembalikan sisa terbaru; tes. |

### AC-04 — Kelola Produk dan Stok

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 04.1 Daftar produk admin, kasir ditolak | ADA | W | Nama, harga, stok, status; RBAC admin. |
| 04.2 Tambah produk dengan kolom wajib | ADA | W | Kategori/deskripsi/foto opsional; tes. |
| 04.3 Kolom wajib kosong ditolak | ADA | W | Validasi menyebut kolom; tes. |
| 04.4 Ubah harga langsung tampil | ADA | W | Harga dibaca dari DB; tes/inspeksi; halaman yang sudah terbuka tunduk pada T-09. |
| 04.5 Hapus produk tanpa riwayat | ADA | W | Produk terhapus; tes. |
| 04.6 Hapus produk berriwayat → nonaktif | ADA | W | Dinonaktifkan, nama tetap; tes. |
| 04.7 Restok +10 dan koreksi -1,50 | ADA | W | Tepat secara `Decimal`; `stock_movements` tercatat; tes. |
| 04.8 Tanpa alasan/koreksi negatif ditolak | SEBAGIAN | W | Restok/adjust tanpa alasan dan koreksi negatif ditolak; tetapi "Atur Stok" mengisi alasan default otomatis bila kosong (`stock.ts:39`, `stocks.ts:351`) (T-06). |

### AC-05 — Harga Pokok dan Satuan

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 05.1 Harga pokok wajib, divalidasi saat buat/ubah | ADA | W | Kosong, huruf, negatif ditolak; tes. |
| 05.2 Kuantitas kg berkoma dan uang Rupiah | ADA | W | `formatKgValue`, `formatRupiah`; tes format; verifikasi visual disarankan. |

### AC-06 — Beranda dan Katalog

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 06.1 Produk + alamat, jam buka, kontak | TIDAK ADA | W | `app/page.tsx` tidak merender profil toko; pengaturan hanya nama/alamat/telepon dan tidak memiliki jam buka (T-08). |
| 06.2 Kartu: foto, nama, harga, label ketersediaan | SEBAGIAN | W | Foto/fallback, nama, harga ada; hanya `Habis`/`Stok: X kg`, tanpa label `Tersedia` (`public-catalog.tsx:160-161`) (T-08). |
| 06.3 Stok ≤ ambang → `Stok terbatas` | TIDAK ADA | W | DTO publik tidak membawa ambang/`isLowStock` (`online-cart.ts:17-25`) (T-08). |
| 06.4 Stok 0 → `Habis`, tombol nonaktif | ADA | W | `public-catalog.tsx`; tombol nonaktif. |
| 06.5 Produk nonaktif tidak tampil; URL langsung 404 | ADA (catatan) | W | Katalog menyaring aktif; belum ada URL detail sehingga semua URL produk langsung 404. |
| 06.6 Responsif 360 px dan 1920 px | BELUM DIUJI | W | Perlu uji visual/browser (NFR-U-03). |

### AC-07 — Detail Produk dan Kuantitas

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 07.1 Halaman detail produk | TIDAK ADA | W | Tidak ada rute detail (T-04). |
| 07.2 Tombol tambah berulang/kurang di detail | TIDAK ADA | W | Tidak ada halaman detail (T-04). |
| 07.3 Input manual 0,25; 0,75; 1,00; 2,50 | TIDAK ADA | W | Tidak ada input manual di detail (T-04). |
| 07.4 Input tidak sah ditolak dengan pesan | SEBAGIAN | W | Parser minimal/kelipatan 0,25 ada di keranjang, tetapi tanpa input detail (T-04). |
| 07.5 Tambah ke Keranjang dan Beli Sekarang | TIDAK ADA | W | Katalog hanya menambah 0,25 kg; tidak ada `Beli Sekarang` (T-04). |

### AC-08 — Keranjang

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 08.1 Tetap ada saat reload/pindah halaman | ADA | W | `localStorage`; peramban lain tidak berbagi. |
| 08.2 Foto, nama, harga/kg, kuantitas, subtotal, total | ADA | W | `online-cart-client.ts`, `public-cart-view.tsx`; perhitungan tanpa ongkir. |
| 08.3 Ubah kuantitas/hapus item, qty tidak sah ditolak | ADA | W | Parser 0,25–20 kg; total maksimal 50 kg; hapus item. |
| 08.4 Keranjang kosong, checkout tidak bisa lanjut | ADA | W | Empty state dan tombol checkout nonaktif. |

### AC-09 — Checkout

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 09.1 Empat langkah berurutan | AC USANG, bukan cacat kode | W | Keputusan 2 Des: checkout satu halaman (`public-checkout-form.tsx`). |
| 09.2 Checkout tamu; nama/telepon wajib, email opsional | ADA (catatan) | W | Nama, telepon, alamat wajib; telepon divalidasi/dinormalisasi; tidak ada kolom email karena checkout disederhanakan. |
| 09.3 Ambil di toko tanpa alamat | AC USANG, bukan cacat kode | W | Semua pesanan online diantar. |
| 09.4 Nama, telepon, alamat, catatan | ADA | W | Field lengkap; catatan opsional. |
| 09.5 Ongkir Rp8.000 tampil | AC USANG, bukan cacat kode | W | Tanpa ongkir. |
| 09.6 Ambil di toko ongkir Rp0 | AC USANG, bukan cacat kode | W | Opsi ambil di toko dihapus. |
| 09.7 Usability <5 menit/4 langkah | AC USANG (perlu uji ulang) | W | Definisi 4 langkah tidak berlaku; perlu uji kegunaan alur baru. |

### AC-10 — Konfirmasi Pesanan

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 10.1 Ringkasan O01–O03 sesuai Lampiran A | AC USANG (sebagian) | W | Fixture memuat ongkir (O02/O03); nomor `TLR-YYYYMMDD-NNNN`, status, ringkasan, dan total tanpa ongkir tetap berlaku. |
| 10.2 Harga berubah saat tinjau → diberi tahu & sesuaikan | SEBAGIAN | W | Server selalu memakai harga DB terbaru dan tidak membuat pesanan dengan harga lama; tetapi saat pembeli sudah di halaman checkout tidak ada polling/konfirmasi ulang, notifikasi hanya saat katalog dimuat (`use-catalog-sync.ts:27-67`) (T-07). |
| 10.3 Stok habis saat konfirmasi | ADA | W | Server menolak 409/`INSUFFICIENT_STOCK`, pesan menyebut sisa stok, pesanan tidak tersimpan; tes. |
| 10.4 Nomor unik, status menunggu, stok berkurang, konfirmasi | ADA | W | Nomor unik berurutan, `pending_payment`, movement `online_order`, struk/ringkasan; pengurangan stok atomik. Pembaruan website terbuka tunduk T-09. |
| 10.5 Kirim ganda dicegah | ADA (catatan) | W | Guard `submitting` (`public-checkout-form.tsx:56,87,419`) dan nomor atomik; belum ada idempotency key server untuk retry jaringan (T-15). |

### AC-11 — Metode dan Instruksi Pembayaran

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 11.1 Ambil di toko/Antar menawarkan metode | AC USANG (sebagian) | W | Bagian ambil di toko usang; pengantaran menawarkan COD dan transfer. |
| 11.2 Admin menonaktifkan COD | TIDAK ADA | W | Tidak ada toggle; kedua metode selalu dirender (`public-checkout-form.tsx:355-395`) (T-05). |
| 11.3 Instruksi transfer: rekening, atas nama, total, batas waktu | SEBAGIAN | W | Bila rekening lengkap, ketiganya tampil; rekening boleh kosong sehingga instruksi hanya "Hubungi toko" dan batas waktu tidak tampil (`public-order-received.tsx:163-194`) (T-05, T-13). |
| 11.4 Instruksi COD: total, metode, batas waktu, tanpa rekening | SEBAGIAN | W | Total, metode, tanpa rekening tampil; `payBefore` tidak tampil untuk COD (`public-order-received.tsx:147-157`) (T-13). |
| 11.5 Transfer ditandai Dibayar; tombol tidak untuk COD | ADA | W | Hanya transfer `pending_payment` yang dapat `mark_paid`; waktu/pelaku tercatat; COD ditolak; tes. |
| 11.6 Tanpa data kartu/kredensial | ADA | W | Formulir, skema, dan halaman tanpa data kartu. |

### AC-12 — Kedaluwarsa dan Pembatalan Pelanggan

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 12.1 Transfer lewat batas waktu → Kedaluwarsa, stok kembali | TIDAK ADA | W | `payBefore` dihitung (`orders.ts:15`, `orders/route.ts:75`) tetapi tidak ada penjadwal/endpoint/transisi; filter `expired` tidak pernah terisi (T-01). |
| 12.2 COD tidak diproses sampai batas waktu → Kedaluwarsa | TIDAK ADA | W | Tidak ada mekanisme kedaluwarsa untuk COD (T-01). |
| 12.3 Dibayar lewat batas waktu tidak kedaluwarsa | ADA (konsekuensi) | W | Tidak ada job kedaluwarsa; status `paid` tidak berubah otomatis. Perlu diuji ulang setelah T-01 dibangun. |
| 12.4 Pembatalan pelanggan (pending/paid) | TIDAK ADA / TERBLOKIR KEBIJAKAN | W | Tidak ada halaman/API pembatalan pelanggan. Untuk pesanan `paid`, kebijakan pengembalian dana belum ditetapkan stakeholder sehingga tidak dapat dianggap selesai (T-01). |
| 12.5 Pembatalan pelanggan saat Diproses ditolak | TIDAK ADA | W | Tidak ada endpoint pembatalan pelanggan untuk menolak/mengarahkan ke toko (T-01). |
| 12.6 Penjadwal dijalankan dua kali tidak menggandakan stok | TIDAK ADA | W | Tidak ada penjadwal; idempotensi pengembalian stok belum dapat diuji (T-01). |

**Dampak AC-12:** pesanan transfer maupun COD yang ditinggalkan tetap berstatus `pending_payment` dan menahan stok tanpa batas waktu. Satu nomor telepon dibatasi 3 pesanan pending; setelah itu pelanggan tidak dapat memesan lagi sampai admin membatalkan manual. Status `expired` di UI/filter tidak pernah tercapai. Ini adalah celah operasional terbesar.

### AC-13 — Alur Status dan Pelacakan

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 13.1 Alur transfer lengkap | ADA | W | `pending_payment -> paid -> processing -> ready -> completed`; tes integrasi. Istilah "Siap Diambil" usang karena tanpa ambil di toko. |
| 13.2 Alur COD lengkap | ADA | W | `pending_payment -> processing -> ready -> completed`; tes. |
| 13.3 Cancel dari pending/paid/processing | ADA | W | Diizinkan; stok dikembalikan; tes. |
| 13.4 Transisi terlarang ditolak | SEBAGIAN | W | Sebagian besar ditolak; **`ready -> cancel` justru diizinkan** oleh UI (`admin-orders-manager.tsx:91-95`) dan server (`admin-orders.ts:266-279`) (T-03). |
| 13.5 COD tidak dapat ditandai Dibayar | ADA | W | `mark_paid` hanya untuk transfer; tes. |
| 13.6 Transfer pending tidak dapat langsung Diproses | ADA | W | Harus `mark_paid`; tes. |
| 13.7 Pelacakan dengan nomor pesanan + telepon | TIDAK ADA | W | Tidak ada halaman/endpoint pelacakan (T-02). |
| 13.8 Input salah ditolak dengan pesan seragam | TIDAK ADA | W | Tidak ada endpoint pelacakan (T-02). |

### AC-14 — Pemrosesan Pesanan oleh Admin

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 14.1 Filter status, cari nomor, cari nama | SEBAGIAN | W | Filter status ada; pencarian nomor/nama tidak ada; tanpa paginasi, daftar dibatasi 200 baris (`admin/orders/route.ts:24-28`, `admin-orders.ts`) (T-10). |
| 14.2 Detail: item, pelanggan, alamat, pembayaran, catatan, riwayat | ADA (catatan) | W | Semua tersedia (`admin-orders-manager.tsx:353-565`); tidak ada jadwal. Cakupan jadwal adalah kontradiksi FR-OAD-02 (W) vs FR-CKO-06 (T) dan harus diklarifikasi Analyst. |
| 14.3 Waktu/pelaku tercatat; transisi di luar alur ditolak | SEBAGIAN | W | Riwayat mencatat waktu/pelaku; transisi `ready -> cancel` lolos (T-03). |
| 14.4 Cancel tanpa alasan ditolak; dengan alasan stok kembali termasuk Diproses | ADA | W | Alasan wajib 3–300 karakter; stok kembali atomik; tes; cancel `ready` adalah kelebihan yang dicakup T-03. |
| 14.5 Selesai masuk laporan; status lain tidak | ADA | W | Hanya `completed` yang masuk laporan; tes. |

### AC-15 — Pengaturan Toko

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 15.1 Ubah ongkir | AC USANG, bukan cacat kode | W | Ongkir dihapus sesuai keputusan. |
| 15.2 Ubah rekening → instruksi berikutnya memakai rekening baru | ADA | W | Rekening dibaca dari `store_settings` saat pesanan dibuat; tes. |
| 15.3 Aktifkan/nonaktifkan metode pembayaran | TIDAK ADA | W | Tidak ada field/toggle; kedua metode selalu tampil (T-05). |
| 15.4 Ubah batas waktu 24 → 12 jam untuk pesanan baru | TIDAK ADA | W | Tidak ada pengaturan; nilai 24 jam konstan (`orders.ts:15`, `orders/route.ts:75`) (T-05). |
| 15.5 Ongkir tidak valid; transfer dengan rekening kosong ditolak | SEBAGIAN | W | Bagian ongkir usang. Validasi rekening kosong tidak ada; rekening parsial/kosong dapat disimpan dan transfer tetap ditawarkan (`validation/admin-order.ts:75-80`, `admin-settings.ts:82-90`) (T-05). |
| 15.6 Semua perubahan tanpa deploy ulang | ADA | W | Konfigurasi tersimpan di DB dan dibaca saat permintaan. |

### AC-16 — Laporan Penjualan

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 16.1 Rentang tanggal inklusif; kasir tidak dapat membuka | ADA | W | `validation/report.ts`, `reports.ts`; tes RBAC 403. |
| 16.2 Baris: nama barang, kg, tanggal, waktu, sumber | SEBAGIAN | W | Nama+kg ada di "Ringkasan per Produk"; tanggal/jam/sumber ada di "Rincian per Transaksi"; tidak ada satu baris rincian item dengan seluruh atribut (`admin-reports-view.tsx:467,547-562`, `reports.ts:220-261`, `reports-excel.ts:124-213`) (T-11). |
| 16.3 Total kg/laba sama dengan jumlah baris | ADA | W | Tes AC-18/agregasi; selisih pembulatan ditampilkan. |
| 16.4 Periode kosong | ADA | W | Empty state "Belum ada penjualan pada periode yang dipilih" (`admin-reports-view.tsx:455`). |
| 16.5 Batas 23:59/00:00 WIB | ADA | W | Tes batas WIB/UTC. |
| 16.6 10.000 baris <5 detik | BELUM DIUJI | P | NFR-P-05 berprioritas Pilihan; bukan syarat kelulusan Wajib. |
| 16.7 K16 Rp13.625 | ADA | W | Tes laporan/Excel K16; pembulatan sekali per transaksi. |

### AC-17 — Laba Kotor

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 17.1 Laba kotor baris/transaksi | ADA | W | Tes 4.000/3.500/11.000; nilai pecahan dihitung per transaksi. |
| 17.2 Ringkasan laba kotor Rp18.500 | ADA | W | Tes. |
| 17.3 Laba bersih tidak tampil per transaksi/barang | ADA | W | Laporan memakai "Laba kotor"; tidak ada laba bersih per baris. |
| 17.4 Ubah harga pokok tidak mengubah laba transaksi lama | ADA | W | Snapshot harga pokok; tes. |
| 17.5 K16 pendapatan 13.625, modal 11.500, laba 2.125 | ADA | W | Tes. |

### AC-18 — Pengakuan Penjualan

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 18.1 Hanya T1, T2, O1 dihitung | ADA | W | Tes integrasi laporan; status lain dikecualikan. |
| 18.2 Online dibuat 27 Nov, Selesai 29 Nov → masuk 29 Nov | ADA | W | Memakai `sold_at`; tes. |
| 18.3 O6/O7 tidak masuk laporan; stok kembali | SEBAGIAN | W | O6 `cancelled` mengembalikan stok dan dikecualikan; O7 `expired` tidak dapat dihasilkan lewat aplikasi karena AC-12 belum ada (T-01). |
| 18.4 Status Selesai terminal | ADA | W | Transisi dari `completed` ditolak; tes. |

### AC-19 — Konsistensi Stok Serentak

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 19.1 50 permintaan serentak, stok 20 kg | BELUM DIUJI | W | Suite hanya menguji dua permintaan serentak (`tests/order.test.ts:536-640`, `tests/pos.test.ts:426-475`). Logika atomik ada; skenario 25 kasir + 25 online belum dijalankan (T-14). |
| 19.2 Stok 5 kg, tepat 20 berhasil dari 50 | BELUM DIUJI | W | Perlu uji beban/konkurensi terkendali (T-14). |
| 19.3 Rekonsiliasi stok akhir/baris penjualan | BELUM DIUJI | W | Perlu pengukuran setelah 19.1/19.2 (T-14). |

### AC-20 — PWA

| Sub-AC | Status | Prio | Bukti/catatan |
|---|---|---|---|
| 20.1 Chrome DevTools Manifest tanpa galat; 192/512 | BELUM DIUJI (statis ADA) | W | `src/app/manifest.ts:5-26`; `public/icons/icon-192.png` dan `icon-512.png` ada; perlu verifikasi Chrome. |
| 20.2 Service worker terdaftar dan aktif | BELUM DIUJI (kode ADA) | W | `PwaRegister` mendaftarkan `/sw.js` (`src/components/pwa-register.tsx:6-9`); SW memiliki install/activate; perlu verifikasi panel Application. |
| 20.3 HTTPS | BELUM DIUJI | W | Bergantung konfigurasi deployment; tidak dapat dibuktikan dari kode lokal. |
| 20.4 Install Android Chrome | BELUM DIUJI | W | Perlu perangkat Android. |
| 20.5 Tambah ke Layar Utama iPhone | BELUM DIUJI | W | Perlu Safari iPhone. |
| 20.6 Mode offline | DI LUAR CAKUPAN MVP | — | Tidak diuji sesuai NFR-R-08; SW tidak memiliki fetch handler dan itu bukan temuan. |

---

## 6. Pengujian yang Masih Diperlukan Sebelum Rilis

| Kode | Pengujian | Cakupan | Catatan |
|---|---|---|---|
| PR-01 | Uji 50 permintaan serentak | AC-19.1–19.3, NFR-F-03 | Campuran 25 kasir + 25 online; catat lingkungan, alat, waktu respons, stok akhir, jumlah penjualan. |
| PR-02 | Uji browser/PWA | AC-20.1–20.5 | Chrome DevTools Application, Android Chrome, iPhone Safari, HTTPS. |
| PR-03 | Uji responsif 360 px dan 1920 px | AC-06.6, NFR-U-03 | Beranda, keranjang, checkout, admin. |
| PR-04 | Uji kegunaan checkout baru | AC-09.7, NFR-U-01 | Definisi langkah baru harus disepakati Tester/Analyst. |
| PR-05 | Uji performa laporan 10.000 baris | AC-16.6, NFR-P-05 | Prioritas Pilihan; jangan jadikan syarat Wajib tanpa koreksi SRS. |
| PR-06 | Uji manual tombol Back setelah logout | AC-01.7 | Kode menghapus cookie; verifikasi perilaku browser. |

---

## 7. Temuan dan Rekomendasi

Tidak ditemukan temuan Fatal. Ringkasan temuan diurutkan berdasarkan prioritas.

| ID | Prioritas | AC/Aturan | Ringkasan | Upaya |
|---|---|---|---|---|
| T-01 | Tinggi | AC-12.1, 12.2, 12.4a, 12.5, 12.6; AC-18.3; FR-BYR-06/FR-PSN-05 | Kedaluwarsa otomatis dan pembatalan pelanggan belum ada | Sedang–besar |
| T-02 | Tinggi | AC-13.7, 13.8; FR-PSN-02 | Pelacakan publik belum ada | Sedang |
| T-03 | Tinggi | AC-13.4, 14.3; FR-PSN-01 | Pesanan `ready` masih dapat dibatalkan | Kecil |
| T-04 | Tinggi | AC-07.1–7.5, AC-03.3; FR-DTL-01–04 | Halaman detail produk belum ada | Sedang–besar |
| T-05 | Tinggi | AC-11.2, 11.3, 15.3, 15.4, 15.5; FR-BYR-02, FR-OAD-10 | Toggle metode, batas waktu bayar, dan validasi rekening belum ada | Sedang |
| T-06 | Tinggi | AC-04.8; aturan keras | Alasan "Atur Stok" dapat kosong/otomatis | Kecil |
| T-07 | Sedang | AC-10.2; FR-CKO-08 | Harga berubah saat tinjau tidak diberitahukan/dikonfirmasi ulang | Kecil–sedang |
| T-08 | Sedang | AC-06.1–6.3; FR-KTL-01/02 | Informasi toko dan label ketersediaan belum lengkap | Kecil–sedang |
| T-09 | Sedang | AC-02.8; FR-KSR-12 | Website terbuka tidak memperbarui stok ≤5 detik | Kecil–sedang |
| T-10 | Sedang | AC-14.1; FR-OAD-01 | Pencarian nomor/nama pesanan admin tidak ada | Kecil |
| T-11 | Sedang | AC-16.2; FR-LAP-01–05,15 | Laporan tidak memiliki baris item gabungan lengkap | Kecil |
| T-12 | Sedang | Aturan keras `Decimal` | `low_stock_threshold` disimpan sebagai number | Kecil |
| T-13 | Sedang | AC-11.3, 11.4; FR-BYR-04 | Batas waktu bayar tidak tampil konsisten pada instruksi | Kecil |
| T-14 | Sedang (bukti uji) | AC-19.1–19.3; NFR-F-03 | Uji 50 permintaan serentak belum dilakukan | Kecil–sedang |
| T-15 | Rendah | FR-BYR-07 (T), catatan AC-10.5 | Tidak ada idempotency key server untuk retry jaringan | Kecil |
| T-16 | Rendah | Ketergantungan npm | 7 advisory (6 high, 1 moderate) dengan paparan terbatas | Sedang |

### T-01 — Kedaluwarsa otomatis dan pembatalan pelanggan belum ada

- **Prioritas:** Tinggi; **Upaya:** sedang–besar; **AC:** 12.1, 12.2, 12.4a, 12.5, 12.6, 18.3.
- **Bukti:** `src/lib/orders.ts:15` dan `src/app/api/v1/orders/route.ts:75` menetapkan batas 24 jam, tetapi tidak ada penjadwal, endpoint, atau transisi ke `expired`; filter `expired` hanya ada di UI/daftar admin. Tidak ada route pembatalan pelanggan.
- **Dampak:** stok pesanan transfer maupun COD tertahan tanpa batas; setelah 3 pesanan `pending_payment` per nomor telepon, pelanggan terblokir dari pesanan baru; laporan dan `AC-18.3` tidak dapat memverifikasi pengembalian stok O7. Pembatalan `paid` juga menunggu kebijakan pengembalian dana yang belum ditetapkan.
- **Rekomendasi:** buat layanan kedaluwarsa idempoten (job tiap 15 menit dan/atau pemeriksaan saat pesanan dibuka) yang mengembalikan stok satu kali hanya untuk `pending_payment` transfer dan COD yang belum diproses; jangan pernah menandai `paid` kedaluwarsa. Tambahkan halaman/endpoint pembatalan pelanggan untuk `pending_payment` (dan `paid` setelah kebijakan ditetapkan), tolak `processing` dengan arahan menghubungi toko. Catat `stock_movements` dan riwayat status. Tambahkan tes: dua eksekusi penjadwal, stok tidak melebihi awal, akses pelanggan.

### T-02 — Pelacakan publik tidak tersedia

- **Prioritas:** Tinggi; **Upaya:** sedang; **AC:** 13.7, 13.8.
- **Bukti:** tidak ada halaman `/lacak` atau API pelacakan; halaman `/pesanan/diterima` hanya membaca struk terakhir dari `sessionStorage` perangkat sendiri.
- **Dampak:** pelanggan tidak dapat memeriksa status dengan nomor pesanan dan telepon setelah menutup sesi; dukungan pelanggan bergantung pada admin.
- **Rekomendasi:** tambahkan formulir pelacakan nomor pesanan + telepon dengan pembandingan nomor ternormalisasi, pesan seragam untuk nomor/telepon salah, rate-limit sederhana, dan tampilan status/ringkasan tanpa membocorkan data pelanggan lain.

### T-03 — Pembatalan dari status `ready` diizinkan

- **Prioritas:** Tinggi; **Upaya:** kecil; **AC:** 13.4, 14.3.
- **Bukti:** UI memasukkan `ready` dalam `canCancel` (`src/components/admin-orders-manager.tsx:91-95`); server mengizinkan `cancel` dari `ready` (`src/lib/admin-orders.ts:266-279`).
- **Dampak:** pesanan yang sudah siap/dikirim dapat dibatalkan dan stok dikembalikan; bertentangan dengan FR-PSN-01/AC-13.4 dan membuka penyalahgunaan stok setelah barang siap.
- **Rekomendasi:** hapus `ready` dari izin cancel di UI dan server; kembalikan galat transisi yang jelas. Tambah tes yang memastikan `ready -> cancel` ditolak dan stok tidak berubah.

### T-04 — Halaman detail produk belum ada

- **Prioritas:** Tinggi; **Upaya:** sedang–besar; **AC:** 07.1–07.5, 03.3.
- **Bukti:** tidak ada `src/app/produk/[id]/page.tsx`; katalog hanya memiliki tombol tambah 0,25 kg (`public-catalog.tsx`). Parser kuantitas keranjang sudah ada, tetapi tidak ada halaman detail, input manual, tombol tambah/kurang, atau `Beli Sekarang`.
- **Dampak:** fitur Wajib FR-DTL-01–04 tidak dapat digunakan; pembeli tidak melihat deskripsi dan tidak dapat memilih kuantitas atau membeli langsung.
- **Rekomendasi:** buat halaman detail dengan foto/fallback, nama, harga/kg, status stok, deskripsi; kontrol ±0,25 kg dan input manual; validasi min 0,25/kelipatan 0,25/maks 20 kg dan sisa stok; tombol `Tambah ke Keranjang` dan `Beli Sekarang` (mengisi/mengarahkan checkout). Produk nonaktif/tidak ditemukan harus 404. Tambah tes komponen/parser dan E2E manual.

### T-05 — Toggle metode pembayaran, batas waktu bayar, dan validasi rekening belum ada

- **Prioritas:** Tinggi; **Upaya:** sedang; **AC:** 11.2, 11.3, 15.3, 15.4, 15.5.
- **Bukti:** `src/lib/admin-settings.ts:30` hanya membaca `store_profile`, `bank_account`, `low_stock_threshold`; `adminSettingsSchema` tidak memiliki field metode/deadline; `public-checkout-form.tsx:355-395` selalu menampilkan COD dan transfer; rekening memakai `optionalShortText` (`validation/admin-order.ts:75-80`) dan disimpan tanpa validasi pasangan lengkap (`admin-settings.ts:82-90`). `src/app/api/v1/orders/route.ts:75` memakai 24 jam hard-coded.
- **Dampak:** admin tidak dapat menonaktifkan metode yang tidak tersedia; transfer dapat dipilih meski rekening kosong/parsial; batas waktu tidak dapat diubah dan tidak seragam dengan setelan yang dibaca `orders.ts`.
- **Rekomendasi:** tambah setelan tervalidasi untuk `payment_methods` (minimal satu aktif), `payment_deadline_hours` (bilangan bulat positif dengan batas wajar), dan validasi rekening lengkap saat transfer aktif; bila transfer dinonaktifkan, jangan tampilkan opsi dan tolak di server. Jadikan satu sumber nilai deadline untuk `payBefore`, instruksi, dan job kedaluwarsa. Tambah tes perubahan setelan dan penolakan rekening kosong.

### T-06 — "Atur Stok" dapat tanpa alasan

- **Prioritas:** Tinggi; **Upaya:** kecil; **AC:** 04.8; aturan keras.
- **Bukti:** `DEFAULT_SET_STOCK_REASON = "Penyesuaian stok"` (`src/lib/validation/stock.ts:39`); `setStock` memakai `params.reason?.trim() || DEFAULT_SET_STOCK_REASON` (`src/lib/stocks.ts:351`); formulir "Atur Stok" menampilkan alasan opsional. Tes saat ini justru mengharapkan alasan otomatis.
- **Dampak:** koreksi stok dapat tercatat dengan alasan generik tanpa penjelasan pelaku; melanggar kontrol audit restok/koreksi dan AC-04.8. Alasan generik juga membuat investigasi selisih stok sulit.
- **Rekomendasi:** jadikan alasan wajib untuk semua mutasi `set`, `restock`, dan `adjust` (trim, panjang minimum, tolak kosong) serta hapus fallback default; perbarui UI dan tes yang meng-encode perilaku lama. Data lama tetap dapat ditampilkan.

### T-07 — Perubahan harga saat tinjau tidak diberitahukan

- **Prioritas:** Sedang; **Upaya:** kecil–sedang; **AC:** 10.2; FR-CKO-08.
- **Bukti:** `useCatalogSync` hanya memuat `/api/v1/catalog` saat mount/perubahan item (`use-catalog-sync.ts:59-67`); server membuat pesanan dengan harga DB terbaru tanpa membandingkan harga yang dilihat pembeli (`orders.ts:223-228`).
- **Dampak:** pesanan tidak pernah memakai harga lama (baik), tetapi pembeli dapat menyetujui total yang berbeda tanpa pemberitahuan; melanggar hak pembeli untuk menyesuaikan.
- **Rekomendasi:** sertakan versi/harga per item pada ringkasan atau kirim harga yang dilihat; server menolak `PRICE_CHANGED` bila berbeda dan mengembalikan harga terbaru, lalu UI menampilkan pemberitahuan dan meminta konfirmasi ulang. Alternatif: polling ringan saat checkout terbuka.

### T-08 — Informasi toko dan label ketersediaan belum lengkap

- **Prioritas:** Sedang; **Upaya:** kecil–sedang; **AC:** 06.1, 06.2, 06.3.
- **Bukti:** `src/app/page.tsx` tidak merender profil toko; pengaturan hanya nama/alamat/telepon dan tidak punya jam buka. `public-catalog.tsx:160-161` hanya menampilkan `Habis`/`Stok: X kg`; DTO publik (`online-cart.ts:17-25`) tidak membawa `threshold`/`isLowStock`.
- **Dampak:** pelanggan tidak melihat alamat/jam/kontak; label `Tersedia` dan `Stok terbatas` sesuai ambang tidak ada sehingga AC-06.1–06.3 gagal.
- **Rekomendasi:** tambah jam buka pada profil toko dan render alamat/telepon/jam di beranda; bawa `isLowStock`/`thresholdKg` (atau label terhitung) ke katalog publik; tampilkan `Tersedia`, `Stok terbatas` saat `qty <= ambang` (termasuk tepat 5,00), dan `Habis`.

### T-09 — Stok website terbuka tidak diperbarui ≤5 detik

- **Prioritas:** Sedang; **Upaya:** kecil–sedang; **AC:** 02.8; FR-KSR-12.
- **Bukti:** katalog publik dimuat server-side saat permintaan dan komponen publik tidak memiliki polling; `useCatalogSync` hanya aktif untuk item keranjang dan tidak berlangganan perubahan.
- **Dampak:** pelanggan yang membiarkan halaman terbuka melihat stok basi; pesanan tetap ditolak server bila melebihi stok, tetapi pengalaman dan AC-02.8 tidak terpenuhi.
- **Rekomendasi:** tambahkan polling berkala (misalnya 3 detik) atau SSE/WebSocket untuk data stok publik, atau revalidasi saat fokus; ukur pada jaringan stabil dan pastikan perubahan kasir terlihat ≤5 detik. Hindari polling berlebihan pada halaman admin.

### T-10 — Daftar pesanan admin tanpa pencarian

- **Prioritas:** Sedang; **Upaya:** kecil; **AC:** 14.1.
- **Bukti:** `src/app/api/v1/admin/orders/route.ts:24-28` hanya membaca `status`; `listAdminOnlineOrders` mengembalikan daftar tanpa parameter `q` dan dibatasi 200 (`admin-orders.ts`).
- **Dampak:** admin tidak dapat menemukan pesanan lama berdasarkan nomor atau nama pelanggan; pesanan di luar 200 terbaru tidak dapat diakses dari daftar.
- **Rekomendasi:** tambahkan parameter `q` yang mencari `order_no` dan nama pelanggan (case-insensitive, aman dari wildcard berlebihan), gabungkan dengan filter status; pertimbangkan paginasi/limit eksplisit. Tambah tes API.

### T-11 — Laporan tidak memiliki baris item gabungan lengkap

- **Prioritas:** Sedang; **Upaya:** kecil; **AC:** 16.2; FR-LAP-01–05, 15.
- **Bukti:** produk diagregasi per produk (`reports.ts:220-286`); transaksi hanya memuat tanggal/jam/sumber/total (`reports.ts:250-261`); UI memisahkan "Ringkasan per Produk" dan "Rincian per Transaksi" (`admin-reports-view.tsx:467,547-562`); lembar "Rincian" Excel tidak memuat nama barang (`reports-excel.ts:171-213`).
- **Dampak:** tidak ada satu baris yang dapat menunjukkan nama barang, kuantitas, tanggal, waktu, dan sumber secara bersamaan; audit penjualan per item sulit.
- **Rekomendasi:** tambahkan rincian item per transaksi (nama barang, qty, tanggal, jam, sumber, transaksi) di laporan UI/Excel, atau ubah "Rincian" menjadi level item sambil mempertahankan ringkasan produk dan total. Pastikan atribut mengikuti format Asia/Jakarta dan tes AC-16.2.

### T-12 — Ambang stok disimpan sebagai floating-point

- **Prioritas:** Sedang; **Upaya:** kecil; **Aturan keras:** berat wajib `Decimal`.
- **Bukti:** `src/lib/admin-settings.ts:90` menyimpan `kg: Number(thresholdDec.toFixed(2))`; parser `parseGlobalThresholdValue` menerima number/string.
- **Dampak:** nilai ambang (kg) kehilangan jaminan presisi desimal dan melanggar aturan keras; risiko pembulatan kecil pada nilai non-bulat.
- **Rekomendasi:** simpan `kg` sebagai string desimal dua digit (misalnya `"5.00"`), sesuaikan parser agar tetap menerima data lama secara aman, dan tambah tes round-trip. Pertimbangkan migrasi data lama.

### T-13 — Batas waktu pembayaran tidak tampil konsisten

- **Prioritas:** Sedang; **Upaya:** kecil; **AC:** 11.3, 11.4; FR-BYR-04.
- **Bukti:** `public-order-received.tsx:147-157` cabang COD tidak menampilkan `payBefore`; cabang transfer menempatkan `Batas Waktu Bayar` di dalam blok `hasBankAccount` (`163-194`), sehingga rekening kosong juga tidak menampilkan deadline.
- **Dampak:** instruksi pembayaran tidak memberi tahu pelanggan kapan batas waktu berlaku, terutama COD; pengingat/penegakan kedaluwarsa nanti akan terasa mendadak.
- **Rekomendasi:** tampilkan `payBefore` di semua metode, termasuk COD, di blok ringkasan yang selalu dirender; samakan label dan format waktu dengan instruksi transfer.

### T-14 — Bukti uji 50 permintaan serentak belum ada

- **Prioritas:** Sedang (bukti uji); **Upaya:** kecil–sedang; **AC:** 19.1–19.3; NFR-F-03.
- **Bukti:** tes konkurensi hanya dua permintaan (`tests/order.test.ts:536-640`, `tests/pos.test.ts:426-475`), padahal AC meminta 50 permintaan campuran 25 kasir + 25 online serta skenario stok 5 kg.
- **Dampak:** desain atomik sudah baik, tetapi belum ada bukti terukur untuk target NFR-F-03; regresi konkurensi/isolasi DB dapat lolos tanpa terdeteksi.
- **Rekomendasi:** jalankan uji beban terkendali di lingkungan uji, catat alat/lingkungan/waktu respons, verifikasi stok akhir dan jumlah baris penjualan; tambahkan tes otomatis bila memungkinkan. Ini bukan bukti cacat kode saat ini, melainkan bukti yang wajib dilengkapi sebelum rilis.

### T-15 — Tidak ada idempotency key server

- **Prioritas:** Rendah; **Upaya:** kecil; **Acuan:** FR-BYR-07 (T), catatan AC-10.5.
- **Bukti:** tombol dicegah ganda di klien (`submitting`) dan nomor pesanan atomik, tetapi API `POST /api/v1/orders` tidak menerima kunci idempotensi; retry jaringan atau dua tab dapat membuat dua pesanan berbeda.
- **Dampak:** risiko pesanan ganda pada gangguan jaringan; tidak menggagalkan AC-10.5 yang hanya menguji klik cepat, dan FR-BYR-07 berprioritas Ditunda.
- **Rekomendasi:** tambahkan `Idempotency-Key` per upaya checkout dan simpan hasilnya, atau catat sebagai perbaikan lanjutan bersama validasi beban.

### T-16 — Kerentanan dependensi npm

- **Prioritas:** Rendah; **Upaya:** sedang; **Sumber:** `npm audit --json`.
- **Bukti:** total 7 advisory (6 high, 1 moderate, 0 critical): `exceljs` (direct) dan `prisma` (direct) high; transitive `@prisma/config`, `effect`, `mysql2`, `unzipper` high dan `uuid` moderate. Dampak khusus: Zip Slip `unzipper`, ReDoS `effect`, SQL injection hanya pada mode `NO_BACKSLASH_ESCAPES` `mysql2`, buffer bound `uuid`.
- **Dampak:** ExcelJS dipakai server-side untuk **menulis** workbook, bukan membuka `.xlsx` tidak tepercaya; `mysql2` tidak dipakai sebagai database aplikasi (PostgreSQL); sebagian temuan berada di tooling Prisma. Paparan produksi diperkirakan terbatas, tetapi audit tetap gagal.
- **Rekomendasi:** evaluasi pembaruan yang kompatibel; perbaikan otomatis npm yang ditawarkan bukan patch dalam rentang saat ini (`exceljs` 1.7.0, `prisma` 6.19.3), jadi jangan jalankan `npm audit fix --force` tanpa uji downgrade/upgrade. Jalankan audit ulang setelah pembaruan dan pertimbangkan penggantian library ekspor bila diperlukan.

---

## 8. Tindak Lanjut per Kelompok

### 8.1 Wajib diperbaiki sebelum rilis

T-01 sampai T-06 (semua Tinggi) dan T-07 sampai T-13 (gap Wajib/aturan keras yang lebih kecil) perlu diselesaikan, dengan prioritas urutan: T-01 (kedaluwarsa/pembatalan pelanggan dan dampak stok), T-05 (kontrol pembayaran), T-02 (pelacakan), T-04 (detail produk), T-03 (transisi `ready`), T-06 (alasan stok), lalu T-07–T-13. Setelah perubahan, tambahkan tes otomatis untuk setiap AC yang terdampak dan uji manual browser.

### 8.2 Bukti/verifikasi wajib sebelum rilis

- T-14 dan PR-01: uji 50 permintaan serentak.
- PR-02: pemasangan PWA di Chrome DevTools, Android Chrome, dan iPhone Safari (HTTPS).
- PR-03–PR-06: responsif, kegunaan checkout baru, performa laporan, tombol Back setelah logout.

### 8.3 Cukup dicatat/diperbaiki lanjutan

- T-15: idempotency key server untuk retry (FR-BYR-07 T; bukan syarat MVP saat ini).
- T-16: pembaruan dependensi/audit ulang.
- Sinkronisasi status Git: perubahan yang belum di-commit harus ditinjau dan dijadwalkan agar kode yang dirilis dapat direproduksi.

### 8.4 Perlu revisi dokumen/keputusan Analyst dan stakeholder

1. **AC USANG:** AC-09.1, 09.3, 09.5, 09.6, 09.7 (checkout 4 langkah/pickup/ongkir), AC-10.1 (fixture O01–O03 memuat ongkir), AC-11.1 (bagian ambil di toko), AC-15.1 (ongkir), dan bagian ongkir AC-15.5. Selaraskan dengan keputusan 2 Desember 2026.
2. **Kebijakan pengembalian dana/pembatalan pesanan `paid` (AC-12.4b):** harus ditetapkan stakeholder sebelum AC ini dapat dibekukan atau diuji.
3. **Jadwal pengiriman/ambil (AC-14.2):** FR-OAD-02 (W) menyebut jadwal, FR-CKO-06 (T) menyebut tanggal/slot waktu; putuskan apakah jadwal masuk MVP.
4. **AC-09.7/NFR-U-01:** definisi empat langkah dan cara pengukuran waktu harus disesuaikan dengan checkout satu halaman atau dinyatakan tidak berlaku.
5. **AC-16.6/NFR-P-05:** tetap berprioritas Pilihan; jangan dijadikan gate Wajib tanpa koreksi SRS.
6. **Definisi ambang `Stok terbatas`:** AC-06.3 menguji 5,00 kg pada ambang ≤5; pastikan apakah `≤` atau `<` yang berlaku di seluruh produk dan data aktual.
7. **Dokumentasikan keputusan 2 Desember 2026** dalam SRS/AC/BRD agar tidak bergantung pada arahan lisan.

---

## 9. Lampiran Verifikasi

- Berkas tes: `tests/admin-order.test.ts`, `tests/auth.test.ts`, `tests/demo-reset.test.ts`, `tests/order.test.ts`, `tests/pos.test.ts`, `tests/product.test.ts`, `tests/report.test.ts`, `tests/stock.test.ts` (8 berkas; 59 tes).
- Perintah uji dijalankan dengan `cmd /c "npm test > ... 2>&1"` karena `& npm test` bermasalah pada PowerShell; hasil akhir: `# tests 59`, `# pass 59`, `# fail 0`, `# duration_ms 93553.6062`.
- Pembersihan data `ZZ-TEST-` diverifikasi setelah tes dengan skrip sementara di luar proyek: semua tabel yang diperiksa bernilai 0.
- Bukti kode utama: `src/app/page.tsx`, `src/app/checkout/page.tsx`, `src/components/public-checkout-form.tsx`, `src/components/public-catalog.tsx`, `src/components/public-order-received.tsx`, `src/components/use-catalog-sync.ts`, `src/lib/orders.ts`, `src/lib/admin-orders.ts`, `src/lib/admin-settings.ts`, `src/lib/stocks.ts`, `src/lib/reports.ts`, `src/lib/reports-excel.ts`, `src/lib/dal.ts`, `src/lib/auth.ts`, `src/proxy.ts`, `src/app/manifest.ts`, `public/sw.js`.
- Kondisi Git akhir audit tidak diubah oleh audit; tidak ada commit atau push yang dilakukan.
