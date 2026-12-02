// Pemeriksaan browser dengan Chrome dan Node.js yang sudah terpasang, tanpa paket tambahan.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const profile = mkdtempSync(path.join(tmpdir(), "bu-cinta-ui-"));
const browser = spawn(process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe", [
  "--headless=new", "--no-first-run", "--no-default-browser-check",
  "--remote-debugging-port=9227", `--user-data-dir=${profile}`, "about:blank",
], { stdio: "ignore" });
let socket;
try {
  let target;
  for (let attempt = 0; attempt < 30; attempt++) {
    try { target = (await (await fetch("http://127.0.0.1:9227/json")).json()).find(tab => tab.type === "page"); if (target) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  if (!target) throw new Error("Chrome belum dapat dibuka.");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const callback = pending.get(message.id);
      pending.delete(message.id);
      message.error ? callback.reject(new Error(message.error.message)) : callback.resolve(message.result);
    }
  };
  function cdp(method, params = {}) {
    return new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  }
  async function evaluate(expression) {
    const result = await cdp("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  }
  async function wait(expression) {
    for (let attempt = 0; attempt < 40; attempt++) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Kondisi tidak terpenuhi: ${expression}`);
  }
  async function click(text, selector = "button") {
    await evaluate(`(() => { const node = [...document.querySelectorAll(${JSON.stringify(selector)})].find(node => node.textContent.trim() === ${JSON.stringify(text)}); if(!node || node.disabled) throw new Error("Tombol tidak tersedia"); node.click(); })()`);
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  async function fill(label, value) {
    await evaluate(`(() => {
      const field = [...document.querySelectorAll("label")].find(node => node.querySelector("span")?.textContent === ${JSON.stringify(label)});
      const input = field?.querySelector("input,textarea");
      if(!input) throw new Error("Field tidak ditemukan");
      Object.getOwnPropertyDescriptor(input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new Event("input", {bubbles:true}));
    })()`);
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  function assert(value, message) { if (!value) throw new Error(message); console.log(`PASS ${message}`); }
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const routes = ["/", "/login", "/admin/produk", "/admin/stok", "/kasir", "/laporan", "/produk/telur-ayam", "/keranjang", "/checkout", "/pembayaran", "/lacak"];
  for (const route of routes) {
    await cdp("Page.navigate", { url: `http://localhost:3000${route}` });
    await wait("document.readyState === 'complete' && !!document.querySelector('h1,h2')");
    const result = await evaluate(`({width:innerWidth,overflow:document.documentElement.scrollWidth > innerWidth,heading:document.querySelector('h1,h2').textContent,external:[...document.querySelectorAll('img[src],link[href],script[src]')].some(node => {const value=node.src || node.href; return value && new URL(value).origin !== location.origin}),internal:/admin123|kasir123|Masuk staf|SQLite|API v1/.test(document.body.innerText)})`);
    assert(!result.overflow && !result.external && !result.internal && result.width === 390, `HP ${route}: ${result.heading}`);
  }
  await cdp("Page.navigate", { url: "http://localhost:3000/login" });
  await wait("!!document.querySelector('input[autocomplete=username]')");
  assert(await evaluate("[...document.querySelectorAll('.login-panel input')].every(input=>input.value==='') && document.querySelector('.login-panel button[type=submit]').disabled"), "Login kosong tanpa kredensial bawaan");
  await cdp("Page.navigate", { url: "http://localhost:3000/admin/produk" });
  await wait("!!document.querySelector('table')");
  assert(await evaluate("document.querySelector('thead').textContent.includes('Harga pokok')"), "Daftar admin menampilkan harga pokok");
  await click("+ Tambah produk");
  await fill("Nama produk", "Telur Pilihan");
  await fill("Harga jual per kg (Rp)", "30000");
  await fill("Harga pokok per kg (Rp)", "25000");
  await click("Simpan produk");
  await wait("!document.querySelector('.modal')");
  await fill("Cari produk", "Telur Pilihan");
  assert(await evaluate("document.querySelector('tbody').textContent.includes('25.000')"), "Produk baru menampilkan harga pokok");
  await click("Hapus");
  await click("Hapus produk");
  await wait("!document.querySelector('.modal')");
  assert(await evaluate("document.querySelector('.empty').textContent.includes('tidak ditemukan')"), "Produk terpilih dapat dihapus");
  await cdp("Page.navigate", { url: "http://localhost:3000/admin/stok" });
  await wait("!!document.querySelector('.stock-number')");
  await click("Restok");
  await fill("Berat yang ditambahkan (kg)", "0,5");
  assert(await evaluate("[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Simpan perubahan').disabled"), "Restok tanpa alasan tidak dapat disimpan");
  await fill("Alasan perubahan (wajib)", "   ");
  assert(await evaluate("[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Simpan perubahan').disabled"), "Alasan berisi spasi ditolak");
  await fill("Alasan perubahan (wajib)", "Kiriman tambahan");
  await click("Simpan perubahan");
  await wait("!document.querySelector('.modal')");
  assert(await evaluate("document.querySelector('.stock-number').textContent === '43 kg' && document.querySelector('tbody tr').textContent.includes('Kiriman tambahan')"), "Restok koma desimal mengubah stok dan riwayat");
  await click("Koreksi");
  await fill("Stok setelah koreksi (kg)", "0.5");
  await fill("Alasan perubahan (wajib)", "Pemeriksaan stok");
  assert(await evaluate("[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Simpan perubahan').disabled"), "Koma wajib pada masukan berat pecahan");
  await fill("Stok setelah koreksi (kg)", "0");
  await click("Simpan perubahan");
  await wait("!document.querySelector('.modal')");
  assert(await evaluate("document.querySelector('.stock-number').textContent === '0 kg'"), "Koreksi bisa menetapkan stok nol");
  await cdp("Page.navigate", { url: "http://localhost:3000/" });
  await wait("!!document.querySelector('.product-card')");
  await click("Tambah 0,5 kg");
  await click("Keranjang (1)");
  await wait("document.querySelector('h1').textContent === 'Keranjang'");
  await fill("Berat (kg)", "1,5");
  assert(await evaluate("document.querySelector('.summary').textContent.includes('43.500')"), "Keranjang menghitung 1,5 kg");
  await click("Lanjut checkout");
  await fill("Nama lengkap", "Pembeli");
  await fill("Nomor HP", "081111111111");
  await click("Buat pesanan");
  await wait("document.querySelector('h1').textContent === 'Pembayaran'");
  assert(await evaluate("document.querySelector('.stock-number').textContent.includes('43.500')"), "Checkout membuka pembayaran dengan total sesuai");
  await click("Lacak pesanan");
  await click("Cari pesanan");
  await wait("!!document.querySelector('.tracking-result')");
  assert(await evaluate("document.querySelector('.tracking-result').textContent.includes('Menunggu pembayaran')"), "Lacak pesanan menampilkan status pesanan baru");
  await fill("Nomor HP", "089999999999");
  await click("Cari pesanan");
  assert(await evaluate("!document.querySelector('.tracking-result') && document.querySelector('[role=alert]').textContent.includes('tidak ditemukan')"), "Lacak menolak nomor HP tidak sesuai");
  await cdp("Page.navigate", { url: "http://localhost:3000/kasir" });
  await wait("!!document.querySelector('.pos-products')");
  await evaluate("document.querySelector('.pos-products button').click()");
  await wait("!!document.querySelector('.basket-row')");
  await fill("Berat (kg)", "0,5");
  await fill("Uang diterima (Rp)", "10000");
  assert(await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Selesaikan penjualan').disabled"), "Kasir menolak uang kurang");
  await fill("Uang diterima (Rp)", "20000");
  await click("Selesaikan penjualan");
  await wait("!!document.querySelector('.receipt')");
  assert(await evaluate("document.querySelector('.receipt').textContent.includes('5.500') && !document.querySelector('select[name=paymentMethod]')"), "Struk menghitung kembalian Rp5.500");
  await click("Tutup", ".modal button");
  await click("Laporan");
  await wait("document.querySelector('h1').textContent === 'Laporan'");
  assert(await evaluate("document.querySelector('tbody').textContent.includes('14.500')"), "Penjualan kasir tampil pada laporan pratinjau");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  for (const route of ["/", "/login", "/admin/produk", "/admin/stok", "/kasir", "/laporan"]) {
    await cdp("Page.navigate", { url: `http://localhost:3000${route}` });
    await wait("document.readyState === 'complete' && !!document.querySelector('h1,h2')");
    assert(await evaluate("document.documentElement.scrollWidth <= innerWidth"), `Desktop ${route} tanpa luapan halaman`);
  }
  console.log("Seluruh pemeriksaan UI berhasil.");
} finally {
  socket?.close();
  browser.kill();
  browser.once("exit", () => { try { rmSync(profile, { recursive: true, force: true }); } catch {} });
}
