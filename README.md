# Toko Telur Bu Cinta

Sistem penjualan untuk Toko Telur Bu Cinta: toko online untuk pembeli, layar kasir, dan halaman admin dalam satu aplikasi web. Dibuat oleh Kelompok 1.

Situs: https://toko-telur-bu-cinta.vercel.app

## Fitur

**Pembeli (tanpa login)**

- Melihat daftar telur, harga per kg, dan sisa stok yang diperbarui otomatis.
- Memesan mulai 0,25 kg dengan kelipatan 0,25 kg.
- Checkout satu halaman, bayar di tempat (COD) atau transfer bank.
- Melacak pesanan dengan nomor pesanan dan nomor telepon, serta membatalkannya selama belum diproses.
- Pesanan diantar ke wilayah sekitar Purwodadi tanpa ongkos kirim.
- Bisa dipasang di HP seperti aplikasi (PWA). Tetap butuh internet.

**Kasir**

- Mencatat penjualan di toko dan menghitung kembalian.
- Melihat riwayat transaksi hari ini dan mencetak struk.

**Admin**

- Dasbor pesanan baru dan peringatan stok sedikit.
- Mengelola pesanan online, produk, dan stok beserta riwayatnya.
- Laporan penjualan dan laba kotor, dengan grafik harian sampai tahunan, cetak, dan unduhan Excel.
- Mengatur profil toko, jam buka, metode pembayaran, rekening, batas waktu bayar, dan batas stok sedikit.
- Membatalkan transaksi kasir yang salah, dengan alasan. Stoknya kembali.
- Mengganti kata sandi sendiri dan kasir, serta melihat catatan aktivitas.
- Bisa membuka layar kasir dan melihat semua transaksi.

Belum tersedia: pembayaran otomatis (payment gateway), notifikasi email, laba bersih, penambahan akun staf lewat aplikasi, dan mode offline.

## Teknologi

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Prisma 7, dan PostgreSQL di Neon. Aplikasi berjalan di Vercel.

## Menjalankan di komputer

**Yang dibutuhkan:** Node.js 22.12 atau lebih baru, npm, dan database PostgreSQL. Pakai database atau branch Neon khusus pengembangan, **jangan database situs asli**.

1. Ambil kode dan pasang paketnya.

   ```sh
   git clone https://github.com/BangArulDev/Toko_Telur_Bu_Cinta.git
   cd Toko_Telur_Bu_Cinta
   npm ci
   ```

2. Salin `.env.example` menjadi `.env.local`, lalu isi nilainya.

   | Variabel | Kegunaan |
   | --- | --- |
   | `DATABASE_URL` | Koneksi database untuk aplikasi (di Neon: alamat pooler) |
   | `DIRECT_URL` | Koneksi langsung untuk perintah Prisma |
   | `SESSION_SECRET` | Kunci sesi login, teks acak minimal 32 karakter |
   | `SESSION_TTL_MINUTES` | Batas tidak aktif sebelum harus login lagi, bawaan 60 menit |
   | `FONNTE_TOKEN` | Opsional, token perangkat Fonnte untuk mengirim WhatsApp ke admin saat ada pesanan baru |
   | `SEED_ADMIN_PASSWORD` | Kata sandi awal akun `admin`, minimal 8 karakter |
   | `SEED_CASHIER_PASSWORD` | Kata sandi awal akun `kasir`, minimal 8 karakter |

   `.env.local` tidak ikut ke Git. Jangan membagikannya atau menulis isinya di dokumen.

3. Untuk database yang masih kosong, jalankan isi `db/schema.sql` sekali, misalnya lewat SQL Editor di Neon.

4. Isi akun dan produk awal.

   ```sh
   npm run seed
   ```

5. Jalankan aplikasi, lalu buka http://localhost:3000. Staf masuk lewat http://localhost:3000/login.

   ```sh
   npm run dev
   ```

## Perintah

| Perintah | Kegunaan |
| --- | --- |
| `npm run dev` | Menjalankan aplikasi untuk pengembangan |
| `npm run build` | Membuat versi produksi |
| `npm start` | Menjalankan hasil build |
| `npm run lint` | Memeriksa kode |
| `npm test` | Menjalankan semua tes |
| `npm run seed` | Mengisi akun dan produk awal |
| `npm run demo:reset` | Membersihkan data untuk demo |

> **Perhatian:** `test`, `seed`, dan `demo:reset` memakai database yang tertulis di `.env.local`. Periksa dulu alamatnya sebelum menjalankan.
>
> - `test` membuat data uji sementara lalu menghapusnya.
> - `seed` menyetel ulang kata sandi `admin` dan `kasir`, serta harga dan status produk awal.
> - `demo:reset` menghapus semua transaksi, pesanan, dan riwayat stok.
> - Produk awal sekarang satu, yaitu "Telur Ayam". Di database lama, `demo:reset` meminta `seed` dijalankan dulu, dan tujuh produk lama perlu dinonaktifkan sendiri dari Kelola Produk.

## Menyiapkan demo

1. Buat branch cadangan di Neon.
2. Lihat pilihan yang tersedia:

   ```sh
   npm run demo:reset -- --help
   ```

3. Jalankan reset. Perintah ini menampilkan jumlah data yang akan dihapus dan meminta nama host database sebelum melanjutkan.

   ```sh
   npm run demo:reset -- --contoh
   ```

`--contoh` membuat transaksi dan pesanan contoh. `--hapus-produk-uji` menghapus produk yang namanya diawali `UJI-` atau `ZZ-TEST-`; produk uji dengan nama lain perlu dihapus atau dinonaktifkan dari Kelola Produk.

## Alur pesanan online

- **COD:** Menunggu Pembayaran → Diproses → Siap / Dikirim → Selesai
- **Transfer bank:** Menunggu Pembayaran → Sudah Dibayar → Diproses → Siap / Dikirim → Selesai

Stok berkurang saat pesanan dibuat dan kembali saat pesanan dibatalkan atau kedaluwarsa. Pesanan yang masih Menunggu Pembayaran sampai batas waktunya (bawaan 24 jam, diatur di Pengaturan Toko) ditutup otomatis. Pengecekan berjalan saat toko atau halaman staf dibuka, bukan dengan jadwal terpisah. Pesanan yang sudah Siap / Dikirim tidak bisa dibatalkan. Pesanan masuk laporan penjualan setelah Selesai.

Transfer bank hanya muncul di checkout jika diaktifkan dan data rekening di Pengaturan Toko lengkap.

## Aturan penting

- Berat dan uang dihitung dengan Decimal, bukan angka pecahan JavaScript. Total dibulatkan satu kali per transaksi.
- Stok tidak boleh negatif, dan setiap perubahan stok tercatat.
- Akun terkunci 15 menit setelah 5 kali salah kata sandi. Mengganti kata sandi mengeluarkan semua sesi lama akun itu.
- Hak akses diperiksa di server. Kasir tidak bisa membuka halaman maupun API admin.
- `db/schema.sql` adalah acuan struktur database. Jangan mengubahnya tanpa persetujuan Programmer.
- Waktu toko memakai zona Asia/Jakarta.

Aturan lengkap ada di [docs/KONTEKS.md](docs/KONTEKS.md).

## Susunan folder

| Folder | Isi |
| --- | --- |
| `src/app` | Halaman, dan API di `src/app/api/v1` |
| `src/components` | Komponen tampilan |
| `src/lib` | Aturan bisnis, akses database, dan validasi |
| `src/app/globals.css` | Warna dan huruf aplikasi |
| `db`, `prisma` | Skema database dan data awal |
| `scripts` | Skrip reset demo |
| `tests` | Tes otomatis |
| `docs` | Dokumen kebutuhan, rancangan, pengujian, dan manual |

## Memperbarui situs

1. Buat branch baru dari `main`, lalu pastikan `npm run lint`, `npm test`, dan `npm run build` lulus.
2. Buat pull request. Vercel membuat versi pratinjau secara otomatis.
3. Setelah digabung ke `main`, Vercel memperbarui situs utama.

Variabel lingkungan untuk situs diatur di dasbor Vercel. Pratinjau bisa memakai database yang sama dengan situs asli, jadi jangan membuat pesanan percobaan di sana sebelum memeriksanya.
