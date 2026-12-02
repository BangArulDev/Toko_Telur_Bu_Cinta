# Pemeriksaan tampilan

- `npm run build` berhasil. Seluruh URL pratinjau dibuat sebagai halaman statis.
- Chrome pada ukuran 390 × 844: beranda, katalog, kasir, laporan, detail produk, keranjang, checkout, pembayaran, dan pelacakan tampil tanpa luapan halaman.
- Chrome pada ukuran 1440 × 900: beranda, katalog, kasir, dan laporan tampil tanpa luapan halaman.
- Katalog dapat dicari dengan nama produk.
- Detail produk, keranjang, dan kasir menolak berat di bawah 0,25 kg. Masukan dengan titik desimal ditolak; koma desimal diterima.
- Kasir menolak uang kurang, menghasilkan kembalian Rp5.500 untuk belanja Rp14.500 dengan uang Rp20.000, dan menampilkan penjualan pada laporan. Kasir tidak memiliki pilihan metode bayar.
- Laporan menampilkan rincian dan laba kotor, dua diagram (harian dan bulanan) berbasis CSS, serta tombol Unduh Excel.
- Tablet (768–1100 px): daftar produk di kiri dan keranjang di kanan. HP: keduanya menumpuk.
- Tidak ada URL gambar/font eksternal atau akun bawaan pada sumber tampilan.

Ulangi pemeriksaan dengan server aktif: `node scripts/verify-ui.mjs`. Skrip memakai Node.js dan Chrome yang sudah terpasang, tanpa dependensi tambahan. Untuk lokasi Chrome berbeda, isi `CHROME_PATH`.

Ini pemeriksaan pratinjau, bukan pemeriksaan autentikasi, pembayaran, atau penyimpanan produksi.
