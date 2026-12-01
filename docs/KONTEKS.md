# Konteks Proyek: Sistem Toko Telur Bu Cinta
Sistem penjualan terpadu: website toko online (PWA), antarmuka kasir, dan antarmuka admin.
Acuan: docs/ (SRS 2.2, SAD 1.2, kriteria penerimaan), db/schema.sql (sumber kebenaran database), _review/designer (HANYA rujukan tampilan; jangan diimpor).
## Teknologi
- Satu proyek Next.js (App Router) + TypeScript + Tailwind. Backend = Route Handler di /api/v1. Tanpa server terpisah.
- PostgreSQL terkelola. Prisma untuk akses data; query stok atomik pakai SQL mentah. Ikuti dokumentasi resmi versi yang terpasang (konfigurasi Prisma dan proteksi rute bisa berbeda antarversi).
- Validasi: Zod. Hash kata sandi: bcryptjs cost 12. Sesi: cookie httpOnly bertanda tangan (JWT, pustaka jose); berakhir setelah 60 menit TIDAK AKTIF, perbarui pada setiap permintaan sukses.
## Aturan keras
- Jangan ubah db/schema.sql atau jalankan migrasi tanpa persetujuan saya.
- Satuan = kg, boleh desimal. Pembelian online minimum dan langkah 0,25 kg. Jangan pakai float JavaScript untuk uang atau kg; pakai Decimal.
- Pembulatan uang: jumlahkan kuantitas x harga semua baris, bulatkan SATU KALI pada total transaksi (setengah ke atas).
- Zona waktu toko: Asia/Jakarta.
- Stok tidak boleh negatif; kurangi stok dengan satu UPDATE atomik (... WHERE qty_kg >= jumlah).
- Harga pokok (cost_per_kg) wajib. Produk berriwayat transaksi hanya dinonaktifkan, tidak dihapus.
- Restok dan koreksi stok wajib beralasan, dicatat di stock_movements dalam satu transaksi database.
- Login memakai NAMA PENGGUNA. Peran: admin dan cashier. Kasir ditolak di SERVER untuk halaman dan API admin.
- Tidak ada tautan ke area staf di halaman publik, tidak ada akun/kata sandi bawaan di kode, tidak ada gambar dari layanan eksternal.
- Kode dan variabel berbahasa Inggris; semua teks untuk pengguna berbahasa Indonesia sederhana, tanpa teks internal.
- Jangan taruh rahasia di kode; baca dari variabel lingkungan.
## Cakupan sekarang (M1)
Fondasi, PWA minimal, login dan hak akses, kelola produk, kelola stok. Tidak termasuk: WhatsApp, payment gateway, email, mode offline.
