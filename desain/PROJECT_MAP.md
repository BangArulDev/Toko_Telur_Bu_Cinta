# Peta komponen dan kontrak integrasi

Seluruh komponen tampilan berada di `src/ui`. Props memakai angka JavaScript untuk harga/berat; input berat menampilkan koma. `parseKg` menerima angka nonnegatif dengan maksimal dua digit pecahan, misalnya `0,5` dan `12,25`.

| Komponen | Data utama | Callback |
| --- | --- | --- |
| Login | `error`, `busy` | `onSubmit({username,password})`, `onBack()` |
| StaffShell | `page`, `children` | `onNavigate(page)` |
| Products | `products` | `onSave(product)`, `onDelete(id)` |
| Stock | `products`, `history` | `onSave({productId,type,before,after,reason})` |
| Cashier | `products`, `items`, `subtotal` | `onAdd(id,kg)`, `onQuantity(id,text)`, `onRemove(id)`, `onComplete(receipt)` |
| Reports | `rows`, `products`, `dates` | `onDates({from,to})` |
| ShopShell | `store`, `count`, `children` | `onNavigate(page)` |
| Shop | `products` | `onProduct(id)`, `onAdd(id,kg)` |
| ProductDetail | `product` | `onAdd(id,kg)`, `onBack()` |
| Cart | `items`, `subtotal` | `onQuantity(id,text)`, `onRemove(id)`, `onCheckout()`, `onBack()` |
| Checkout | `items`, `subtotal`, `store` | `onSubmit({name,phone,fulfillment,address,note,fee,total})`, `onBack()` |
| Payment | `order`, `store` | `onTrack()` |
| Tracking | `order`, `error`, `initialNumber`, `initialPhone` | `onSearch({number,phone})` |

Produk: `{id,name,description,price,cost,stock,minimum,active}`. Harga jual/pokok dalam rupiah per kg; stok/batas stok dalam kg. Item keranjang menambah `{quantity,quantityText?,error?}`. Baris laporan: `{number,date,productId,quantity,revenue,cost}`. Riwayat stok: `{id,date,productId,type,before,after,reason,actor}`.

`Restok` menambah berat; `Koreksi` menetapkan stok akhir, termasuk nol. Keduanya mengharuskan alasan setelah trim. Backend perlu menghitung ulang perubahan menggunakan stok terkini dan mencatat petugas/waktu yang terautentikasi.

Pengendali pratinjau `Preview.js` tidak melakukan request jaringan, penyimpanan browser, atau autentikasi. Routing pratinjau memakai History API dan wrapper Next.js. Pengembang bisa mengganti pengendali dan memakai komponen langsung di halaman aplikasi utama.

Form menggunakan label, pesan validasi, dan fokus terlihat. Modal memiliki role dialog, Escape, pembatasan fokus, serta pengembalian fokus. Tabel panjang dapat digeser di HP; kartu, kasir, dan checkout menumpuk pada layar sempit.

`app/globals.css` menyediakan tata letak responsif dan cetak struk/laporan. Data tiruan dan informasi rekening hanya ada di `mock-data.js`; jangan impor file itu ke integrasi produksi.
