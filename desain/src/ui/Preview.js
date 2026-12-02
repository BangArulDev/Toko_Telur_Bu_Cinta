"use client";

// Pengendali pratinjau saja. Ganti callback dengan integrasi milik aplikasi utama.
import { useEffect, useState } from "react";
import { mockData } from "./mock-data";
import { Login, Products, StaffShell, Stock } from "./Admin";
import { Cart, Checkout, Payment, ProductDetail, Shop, ShopShell, Tracking } from "./Shop";
import { Cashier, Reports } from "./Sales";
import { parseKg, kg } from "./shared";
import { paths, pageForPath } from "./routes";

function locationPage() {
  return pageForPath(window.location.pathname);
}
export default function Preview({ initialPage = "shop", initialProductId = "" }) {
  const [page, setPage] = useState(initialPage), [products, setProducts] = useState(() => mockData.products.map(p => ({ ...p }))), [history, setHistory] = useState(mockData.stockHistory);
  const [cart, setCart] = useState({}), [pos, setPos] = useState({}), [productId, setProductId] = useState(initialProductId), [notice, setNotice] = useState("");
  const [order, setOrder] = useState(mockData.order), [tracking, setTracking] = useState(null), [trackingError, setTrackingError] = useState("");
  const [rows, setRows] = useState(mockData.reports), [dates, setDates] = useState({ from: "", to: "" });
  useEffect(() => {
    function sync() { setPage(locationPage()); setProductId(decodeURIComponent(window.location.pathname.split("/")[2] || "")); }
    sync(); window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(""), 3500); return () => clearTimeout(timer); }, [notice]);
  function navigate(next, id) { window.history.pushState({}, "", next === "detail" ? `/produk/${encodeURIComponent(id)}` : paths[next]); setPage(next); if (id) setProductId(id); window.scrollTo(0, 0); }
  function add(setter, id, quantity) {
    const product = products.find(p => p.id === id);
    setter(current => {
      const next = Math.round(((current[id]?.quantity || 0) + quantity) * 100) / 100;
      if (!product || next > product.stock) { setNotice(`Stok tersedia hanya ${kg(product?.stock || 0)}.`); return current; }
      setNotice(`${product.name} ditambahkan.`);
      return { ...current, [id]: { quantity: next } };
    });
  }
  function quantity(setter, id, text) {
    const parsed = parseKg(text), product = products.find(p => p.id === id);
    setter(current => ({ ...current, [id]: { ...current[id], quantityText: text, quantity: Number.isFinite(parsed) && parsed > 0 ? parsed : current[id].quantity, error: !Number.isFinite(parsed) || parsed <= 0 ? "Gunakan berat lebih dari 0, dengan koma desimal." : parsed > product.stock ? `Stok tersedia ${kg(product.stock)}.` : "" } }));
  }
  function remove(setter, id) { setter(current => { const next = { ...current }; delete next[id]; return next; }); }
  const itemsFor = basket => products.filter(p => basket[p.id]).map(p => ({ ...p, ...basket[p.id], error: basket[p.id].error || (basket[p.id].quantity > p.stock ? `Stok tersedia ${kg(p.stock)}.` : "") }));
  const cartItems = itemsFor(cart), posItems = itemsFor(pos);
  const subtotal = items => items.reduce((sum, i) => sum + Math.round(i.price * i.quantity), 0);
  const cartProps = { items: cartItems, subtotal: subtotal(cartItems), onQuantity: (id, text) => quantity(setCart, id, text), onRemove: id => remove(setCart, id) };
  let content;
  if (page === "login") content = <Login onBack={() => navigate("shop")} onSubmit={() => navigate("products")} />;
  else if (["products", "stock", "cashier", "reports"].includes(page)) {
    content = <StaffShell page={page} onNavigate={navigate}>
      {page === "products" && <Products products={products} onSave={data => { setProducts(current => data.id ? current.map(p => p.id === data.id ? data : p) : [...current, { ...data, id: `produk-${Date.now()}` }]); setNotice("Produk disimpan."); }} onDelete={id => { setHistory(current => current.map(h => ({ ...h, productName: h.productName || products.find(p => p.id === h.productId)?.name }))); setProducts(current => current.filter(p => p.id !== id)); remove(setCart, id); remove(setPos, id); setNotice("Produk dihapus."); }} />}
      {page === "stock" && <Stock products={products} history={history} onSave={change => { setProducts(current => current.map(p => p.id === change.productId ? { ...p, stock: change.after } : p)); setHistory(current => [{ ...change, id: `stok-${Date.now()}`, date: new Date().toISOString(), actor: "Admin" }, ...current]); setNotice("Perubahan stok disimpan."); }} />}
      {page === "cashier" && <Cashier products={products} items={posItems} subtotal={subtotal(posItems)} onAdd={(id, value) => add(setPos, id, value)} onQuantity={(id, text) => quantity(setPos, id, text)} onRemove={id => remove(setPos, id)} onComplete={receipt => {
        const stamp = Date.now(), date = new Date().toLocaleDateString("en-CA");
        setProducts(current => current.map(p => ({ ...p, stock: Math.round((p.stock - (pos[p.id]?.quantity || 0)) * 100) / 100 })));
        setRows(current => [...receipt.items.map(i => ({ number: `TRX-${stamp}`, date, productId: i.id, productName: i.name, quantity: i.quantity, revenue: Math.round(i.price * i.quantity), cost: Math.round(i.cost * i.quantity) })), ...current]); setPos({});
      }} />}
      {page === "reports" && <Reports rows={rows} products={products} dates={dates} onDates={setDates} />}
    </StaffShell>;
  } else {
    content = <ShopShell store={mockData.store} count={cartItems.length} onNavigate={navigate}>
      {page === "shop" && <Shop products={products} onProduct={id => navigate("detail", id)} onAdd={(id, value) => add(setCart, id, value)} />}
      {page === "detail" && <ProductDetail key={productId} product={products.find(p => p.id === productId && p.active)} onBack={() => navigate("shop")} onAdd={(id, value) => add(setCart, id, value)} />}
      {page === "cart" && <Cart {...cartProps} onCheckout={() => navigate("checkout")} onBack={() => navigate("shop")} />}
      {page === "checkout" && <Checkout {...cartProps} store={mockData.store} onBack={() => navigate("cart")} onSubmit={data => { setOrder({ ...data, number: `BC-${Date.now()}`, items: cartItems.map(i => ({ productId: i.id, quantity: i.quantity })), status: "Menunggu pembayaran", timeline: ["Pesanan diterima", "Menunggu pembayaran"] }); setCart({}); navigate("payment"); }} />}
      {page === "payment" && <Payment order={order} store={mockData.store} onTrack={() => { setTracking(null); navigate("tracking"); }} />}
      {page === "tracking" && <Tracking initialNumber={order.number} initialPhone={order === mockData.order ? "" : order.phone} order={tracking} error={trackingError} onSearch={({ number, phone }) => { if (number === order.number && phone === order.phone) { setTracking(order); setTrackingError(""); } else { setTracking(null); setTrackingError("Pesanan tidak ditemukan. Periksa nomor pesanan dan nomor HP."); } }} />}
    </ShopShell>;
  }
  return <>{content}{notice && <div className="toast" role="status">{notice}</div>}</>;
}
