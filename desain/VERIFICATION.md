# Pemeriksaan tampilan

Pemeriksaan pada 29 November 2026:

- `npm run build` berhasil. Seluruh URL pratinjau dibuat sebagai halaman statis.
- Chrome pada ukuran 390 × 844: beranda, login, produk admin, stok, kasir, laporan, detail produk, keranjang, checkout, pembayaran, dan pelacakan tampil tanpa luapan halaman.
- Chrome pada ukuran 1440 × 900: beranda, login, produk admin, stok, kasir, dan laporan tampil tanpa luapan halaman.
- Restok tidak bisa disimpan dengan alasan kosong atau hanya spasi. Restok 0,5 kg memperbarui stok dan menambah riwayat. Masukan dengan titik desimal ditolak; koreksi ke nol diterima.
- Login mulai dengan kolom kosong. Tambah dan hapus produk terpilih berhasil; harga pokok tampil pada daftar admin.
- Keranjang 1,5 kg menghasilkan Rp43.500. Checkout membuka pembayaran dengan total sama. Pelacakan menampilkan pesanan baru dan menolak nomor HP berbeda.
- Kasir menolak uang kurang, menghasilkan kembalian Rp5.500 untuk belanja Rp14.500 dengan uang Rp20.000, dan menampilkan penjualan pada laporan.
- `/api/v1/products` dan `/peta-proyek.html` menghasilkan 404.
- Tidak ada URL gambar/font eksternal atau akun bawaan pada sumber UI. Data lokal lama tidak digunakan oleh tampilan.

Ulangi pemeriksaan dengan server aktif: `node scripts/verify-ui.mjs`. Skrip memakai Node.js dan Chrome yang sudah terpasang, tanpa dependensi tambahan. Untuk lokasi Chrome berbeda, isi `CHROME_PATH`.

Ini pemeriksaan pratinjau, bukan pemeriksaan autentikasi, pembayaran, atau penyimpanan produksi.
