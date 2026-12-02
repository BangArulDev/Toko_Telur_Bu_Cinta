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
    await wait(`(() => { const node = [...document.querySelectorAll(${JSON.stringify(selector)})].find(node => node.textContent.trim() === ${JSON.stringify(text)}); return !!node && Object.keys(node).some(key => key.startsWith("__reactProps$")); })()`);
    await evaluate(`(() => { const node = [...document.querySelectorAll(${JSON.stringify(selector)})].find(node => node.textContent.trim() === ${JSON.stringify(text)}); if(!node || node.disabled) throw new Error("Tombol tidak tersedia"); node.click(); })()`);
    await new Promise(resolve => setTimeout(resolve, 120));
  }
  async function fill(label, value) {
    await wait(`(() => { const field = [...document.querySelectorAll("label")].find(node => node.querySelector("span")?.textContent === ${JSON.stringify(label)}); const input = field?.querySelector("input,textarea"); return !!input && Object.keys(input).some(key => key.startsWith("__reactProps$")); })()`);
    await evaluate(`(() => {
      const field = [...document.querySelectorAll("label")].find(node => node.querySelector("span")?.textContent === ${JSON.stringify(label)});
      const input = field?.querySelector("input,textarea");
      if(!input) throw new Error("Field tidak ditemukan");
      Object.getOwnPropertyDescriptor(input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new Event("input", {bubbles:true}));
    })()`);
    await new Promise(resolve => setTimeout(resolve, 120));
  }
  function assert(value, message) { if (!value) throw new Error(message); console.log(`PASS ${message}`); }
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const routes = ["/", "/katalog", "/kasir", "/laporan", "/produk/telur-ayam", "/keranjang", "/checkout", "/pembayaran", "/lacak"];
  for (const route of routes) {
    await cdp("Page.navigate", { url: `http://localhost:3000${route}` });
    await wait("document.readyState === 'complete' && !!document.querySelector('h1,h2')");
    const result = await evaluate(`({width:innerWidth,overflow:document.documentElement.scrollWidth > innerWidth,heading:document.querySelector('h1,h2').textContent,external:[...document.querySelectorAll('img[src],link[href],script[src]')].some(node => {const value=node.src || node.href; return value && new URL(value).origin !== location.origin}),internal:/admin123|kasir123|Masuk staf|Login|SQLite|API v1/.test(document.body.innerText)})`);
    assert(!result.overflow && !result.external && !result.internal && result.width === 390, `HP ${route}: ${result.heading} ${JSON.stringify(result)}`);
  }
  await cdp("Page.navigate", { url: "http://localhost:3000/katalog" });
  await wait("!!document.querySelector('.product-card')");
  assert(await evaluate("document.querySelectorAll('.product-card').length === 3"), "Katalog menampilkan tiga produk");
  await fill("Cari produk", "Bebek");
  assert(await evaluate("document.querySelectorAll('.product-card').length === 1"), "Katalog dapat dicari");
  await cdp("Page.navigate", { url: "http://localhost:3000/produk/telur-ayam" });
  await wait("!!document.querySelector('.detail-grid')");
  await fill("Berat (kg)", "0,1");
  await click("Tambah ke keranjang");
  assert(await evaluate("!!document.querySelector('.error')"), "Detail produk menolak berat di bawah 0,25 kg");
  await fill("Berat (kg)", "0,25");
  await click("Tambah ke keranjang");
  await wait("!!document.querySelector('.toast')");
  assert(await evaluate("document.querySelector('.toast').textContent.includes('ditambahkan')"), "Detail produk menambah 0,25 kg");
  await cdp("Page.navigate", { url: "http://localhost:3000/" });
  await wait("!!document.querySelector('.product-card')");
  await click("Tambah 0,5 kg");
  await click("Keranjang (1)");
  await wait("document.querySelector('h1').textContent === 'Keranjang'");
  await fill("Berat (kg)", "1,5");
  assert(await evaluate("document.querySelector('.summary').textContent.includes('43.500')"), "Keranjang menghitung 1,5 kg");
  await fill("Berat (kg)", "0,1");
  assert(await evaluate("document.querySelector('.summary button').disabled && !!document.querySelector('.error')"), "Keranjang menolak berat di bawah 0,25 kg");
  await fill("Berat (kg)", "1,5");
  await click("Lanjut checkout");
  await fill("Nama lengkap", "Pembeli");
  await fill("Nomor HP", "081111111111");
  await click("Buat pesanan");
  await wait("document.querySelector('h1').textContent === 'Pembayaran'");
  assert(await evaluate("document.querySelector('.stock-number').textContent.includes('43.500')"), "Checkout membuka pembayaran dengan total sesuai");
  assert(await evaluate("[...document.querySelectorAll('.pay-option strong')].map(n=>n.textContent).join('|') === 'Bayar di tempat|Transfer'"), "Pembayaran menampilkan bayar di tempat dan transfer");
  await click("Lacak pesanan");
  await click("Cari pesanan");
  await wait("!!document.querySelector('.tracking-result')");
  assert(await evaluate("document.querySelector('.tracking-result').textContent.includes('Menunggu pembayaran')"), "Lacak pesanan menampilkan status pesanan baru");
  await fill("Nomor telepon", "089999999999");
  await click("Cari pesanan");
  assert(await evaluate("!document.querySelector('.tracking-result') && document.querySelector('[role=alert]').textContent.includes('tidak ditemukan')"), "Lacak menolak nomor telepon tidak sesuai");
  await cdp("Page.navigate", { url: "http://localhost:3000/kasir" });
  await wait("!!document.querySelector('.pos-products')");
  assert(await evaluate("!document.querySelector('select')"), "Kasir tanpa pilihan metode bayar");
  await wait("Object.keys(document.querySelector('.pos-products button')).some(key => key.startsWith('__reactProps$'))");
  await evaluate("document.querySelector('.pos-products button').click()");
  await wait("!!document.querySelector('.basket-row')");
  await fill("Berat (kg)", "0,5");
  await fill("Uang diterima (Rp)", "10000");
  assert(await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Proses').disabled"), "Kasir menolak uang kurang");
  await fill("Berat (kg)", "0,1");
  assert(await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Proses').disabled && !!document.querySelector('.error')"), "Kasir menolak berat di bawah 0,25 kg");
  await fill("Berat (kg)", "0,5");
  await fill("Uang diterima (Rp)", "20000");
  await click("Proses");
  await wait("!!document.querySelector('.receipt')");
  assert(await evaluate("document.querySelector('.receipt').textContent.includes('5.500')"), "Struk menghitung kembalian Rp5.500");
  await click("Tutup", ".modal button");
  await click("Laporan");
  await wait("document.querySelector('h1').textContent === 'Laporan'");
  assert(await evaluate("document.querySelector('tbody').textContent.includes('14.500')"), "Penjualan kasir tampil pada laporan");
  assert(await evaluate("document.querySelectorAll('.charts .bars').length === 2"), "Laporan menampilkan diagram harian dan bulanan");
  assert(await evaluate("document.querySelectorAll('.bars .bar').length > 0"), "Diagram memiliki batang data");
  assert(await evaluate("[...document.querySelectorAll('button')].some(b=>b.textContent==='Unduh Excel')"), "Laporan menyediakan tombol Unduh Excel");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 900, height: 1000, deviceScaleFactor: 1, mobile: false });
  await cdp("Page.navigate", { url: "http://localhost:3000/kasir" });
  await wait("!!document.querySelector('.pos-grid')");
  assert(await evaluate("getComputedStyle(document.querySelector('.pos-grid')).gridTemplateColumns.split(' ').length >= 2"), "Tablet menampilkan produk di kiri dan keranjang di kanan");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await cdp("Page.navigate", { url: "http://localhost:3000/kasir" });
  await wait("!!document.querySelector('.pos-grid')");
  assert(await evaluate("getComputedStyle(document.querySelector('.pos-grid')).gridTemplateColumns.split(' ').length === 1"), "HP menumpuk produk dan keranjang");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  for (const route of ["/", "/katalog", "/kasir", "/laporan"]) {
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
