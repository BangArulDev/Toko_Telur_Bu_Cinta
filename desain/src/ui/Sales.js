"use client";

import { useMemo, useState } from "react";
import { BasketItems } from "./Shop";
import { Brand, Button, EggArt, Field, Modal, kg, money, MIN_KG } from "./shared";

export function SalesShell({ page, onNavigate, children }) {
  const links = [["cashier", "Kasir"], ["reports", "Laporan"]];
  return <div className="staff-shell"><aside className="sidebar"><Brand /><p className="muted">Toko telur</p><nav>{links.map(([key, label]) => <button key={key} className={page === key ? "selected" : ""} onClick={() => onNavigate(key)}>{label}</button>)}</nav><button className="logout" onClick={() => onNavigate("shop")}>Buka toko</button></aside><main className="staff-main">{children}</main></div>;
}
export function Cashier({ products, items, subtotal, onAdd, onQuantity, onRemove, onComplete }) {
  const [search, setSearch] = useState(""), [paid, setPaid] = useState(""), [receipt, setReceipt] = useState(null);
  const enough = /^\d+$/.test(paid) && Number(paid) >= subtotal;
  const blocked = !items.length || items.some(i => i.error);
  const list = products.filter(p => p.active && p.name.toLowerCase().includes(search.toLowerCase()));
  return <><div className="page-head"><div><p className="eyebrow">PENJUALAN TOKO</p><h1>Kasir</h1><p className="muted">Pilih produk, masukkan berat belanja, lalu terima uang pembayaran.</p></div></div><div className="pos-grid"><section><Field label="Cari produk"><input type="search" placeholder="Nama produk" value={search} onChange={e => setSearch(e.target.value)} /></Field><div className="pos-products">{list.map(p => <button className="panel" key={p.id} onClick={() => onAdd(p.id, 0.5)} disabled={p.stock < MIN_KG}><EggArt /><strong>{p.name}</strong><span>{money(p.price)} / kg</span><small>Tersedia {kg(p.stock)} · Tambah 0,5 kg</small></button>)}{!list.length && <p className="empty">Produk tidak ditemukan.</p>}</div></section><section className="panel"><h2>Belanja pelanggan</h2>{items.length ? <BasketItems items={items} onQuantity={onQuantity} onRemove={onRemove} /> : <p className="empty">Belum ada produk dipilih.</p>}<div className="summary-line total"><span>Total</span><strong>{money(subtotal)}</strong></div><form onSubmit={event => { event.preventDefault(); if (!enough || blocked) return; const result = { items: items.map(i => ({ ...i })), total: subtotal, paid: Number(paid), change: Number(paid) - subtotal }; onComplete(result); setReceipt(result); setPaid(""); }}><Field label="Uang diterima (Rp)"><input required inputMode="numeric" placeholder="0" value={paid} onChange={e => setPaid(e.target.value)} /></Field>{paid && !enough && <p className="error">Uang yang diterima belum cukup.</p>}<div className="summary-line"><span>Kembalian</span><strong>{money(enough ? Number(paid) - subtotal : 0)}</strong></div><Button disabled={!enough || blocked} type="submit">Proses</Button></form></section></div>{receipt && <Modal title="Struk penjualan" onClose={() => setReceipt(null)}><div className="receipt"><h2>Toko Telur Bu Cinta</h2>{receipt.items.map(i => <div className="summary-line" key={i.id}><span>{i.name}<small className="block">{kg(i.quantity)} × {money(i.price)}</small></span><strong>{money(Math.round(i.quantity * i.price))}</strong></div>)}<div className="summary-line total"><span>Total</span><strong>{money(receipt.total)}</strong></div><div className="summary-line"><span>Uang diterima</span><span>{money(receipt.paid)}</span></div><div className="summary-line"><span>Kembalian</span><span>{money(receipt.change)}</span></div><p>Terima kasih sudah berbelanja.</p></div><div className="actions no-print"><Button variant="outline" onClick={() => window.print()}>Cetak struk</Button><Button onClick={() => setReceipt(null)}>Tutup</Button></div></Modal>}</>;
}
function Bars({ data }) {
  const max = Math.max(1, ...data.map(d => d.value));
  return <div className="bars">{data.map(d => <div className="bar" key={d.label}><span className="bar-value">{money(d.value)}</span><div className="bar-track"><div className="bar-fill" style={{ height: `${Math.max(3, Math.round((d.value / max) * 100))}%` }} /></div><span className="bar-label">{d.label}</span></div>)}</div>;
}
function downloadReport(rows, products, dates) {
  const header = ["Transaksi", "Tanggal", "Produk", "Berat (kg)", "Penjualan", "Harga pokok", "Laba kotor"];
  const body = rows.map(row => [row.number, row.date, products.find(p => p.id === row.productId)?.name || row.productName || "", String(row.quantity).replace(".", ","), row.revenue, row.cost, row.revenue - row.cost]);
  const total = ["Total", "", "", String(rows.reduce((sum, row) => sum + row.quantity, 0)).replace(".", ","), rows.reduce((sum, row) => sum + row.revenue, 0), rows.reduce((sum, row) => sum + row.cost, 0), rows.reduce((sum, row) => sum + row.revenue - row.cost, 0)];
  const csv = [header, ...body, total].map(line => line.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `laporan-${dates.from || "awal"}-${dates.to || "akhir"}.csv`;
  document.body.appendChild(link); link.click(); link.remove();
  URL.revokeObjectURL(url);
}
export function Reports({ rows, products, dates, onDates }) {
  const filtered = rows.filter(row => (!dates.from || row.date >= dates.from) && (!dates.to || row.date <= dates.to));
  const total = key => filtered.reduce((sum, row) => sum + row[key], 0);
  const invalid = dates.from && dates.to && dates.from > dates.to;
  const daily = useMemo(() => {
    const map = new Map();
    for (const row of filtered) map.set(row.date, (map.get(row.date) || 0) + row.revenue);
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-14).map(([date, value]) => ({ label: new Date(`${date}T12:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short" }), value }));
  }, [filtered]);
  const monthly = useMemo(() => {
    const map = new Map();
    for (const row of filtered) { const key = row.date.slice(0, 7); map.set(key, (map.get(key) || 0) + row.revenue); }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, value]) => ({ label: new Date(`${key}-01T12:00:00`).toLocaleDateString("id-ID", { month: "short", year: "numeric" }), value }));
  }, [filtered]);
  return <><div className="page-head"><div><p className="eyebrow">PENJUALAN DAN LABA</p><h1>Laporan</h1><p className="muted">Lihat penjualan dan laba kotor pada rentang tanggal pilihan.</p></div><div className="actions"><Button variant="outline" onClick={() => downloadReport(filtered, products, dates)}>Unduh Excel</Button><Button variant="outline" onClick={() => window.print()}>Cetak</Button></div></div><section className="panel two-col"><Field label="Dari tanggal"><input type="date" value={dates.from} max={dates.to || undefined} onChange={e => onDates({ ...dates, from: e.target.value })} /></Field><Field label="Sampai tanggal"><input type="date" value={dates.to} min={dates.from || undefined} onChange={e => onDates({ ...dates, to: e.target.value })} /></Field>{invalid && <p className="error">Tanggal akhir harus setelah tanggal awal.</p>}</section><div className="stats four"><div className="panel"><small>Penjualan</small><strong>{money(total("revenue"))}</strong></div><div className="panel"><small>Harga pokok</small><strong>{money(total("cost"))}</strong></div><div className="panel"><small>Laba kotor</small><strong>{money(total("revenue") - total("cost"))}</strong></div><div className="panel"><small>Berat terjual</small><strong>{kg(total("quantity"))}</strong></div></div><div className="charts"><section className="panel"><h2>Penjualan harian</h2>{daily.length ? <Bars data={daily} /> : <p className="empty">Belum ada penjualan.</p>}</section><section className="panel"><h2>Penjualan bulanan</h2>{monthly.length ? <Bars data={monthly} /> : <p className="empty">Belum ada penjualan.</p>}</section></div><section className="panel"><h2>Rincian penjualan</h2><div className="table-scroll" style={{ overflowX: "auto" }}><table className="report-table"><thead><tr><th>Transaksi</th><th>Tanggal</th><th>Produk</th><th>Berat</th><th>Penjualan</th><th>Harga pokok</th><th>Laba kotor</th></tr></thead><tbody>{filtered.map(row => <tr key={row.number + row.productId}><td data-label="Transaksi">{row.number}</td><td data-label="Tanggal">{new Date(`${row.date}T12:00:00`).toLocaleDateString("id-ID")}</td><td data-label="Produk">{products.find(p => p.id === row.productId)?.name || row.productName}</td><td data-label="Berat">{kg(row.quantity)}</td><td data-label="Penjualan">{money(row.revenue)}</td><td data-label="Harga pokok">{money(row.cost)}</td><td data-label="Laba kotor">{money(row.revenue - row.cost)}</td></tr>)}</tbody></table></div>{!filtered.length && <p className="empty">Belum ada penjualan pada tanggal ini.</p>}</section></>;
}
