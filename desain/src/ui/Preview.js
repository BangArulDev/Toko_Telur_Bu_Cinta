"use client";

// Pengendali pratinjau saja. Ganti callback dengan integrasi milik aplikasi utama.
import { useEffect, useState } from "react";
import { mockData } from "./mock-data";
import { Catalog, Cart, Checkout, Payment, ProductDetail, Shop, ShopShell, Tracking } from "./Shop";
import { Cashier, Reports, SalesShell } from "./Sales";
import { checkKg, kg } from "./shared";
import { paths, pageForPath } from "./routes";

function locationPage() {
  return pageForPath(window.location.pathname);
}
export default function Preview({ initialPage = "shop", initialProductId = "" }) {
  const [page, setPage] = useState(initialPage), [products, setProducts] = useState(() => mockData.products.map(p => ({ ...p })));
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
  function add(setter, id, quantityKg) {
    const product = products.find(p => p.id === id);
    if (!product) return;
    setter(current => {
      const next = Math.round(((current[id]?.quantity || 0) + quantityKg) * 100) / 100;
      if (next > product.stock) { setNotice(`Stok tersedia hanya ${kg(product.stock)}.`); return current; }
      setNotice(`${product.name} ditambahkan.`);
      return { ...current, [id]: { quantity: next, quantityText: String(next).replace(".", ","), error: "" } };
    });
  }
  function quantity(setter, id, text) {
    const product = products.find(p => p.id === id);
    const { parsed, error } = checkKg(text, product?.stock);
    setter(current => ({ ...current, [id]: { ...current[id], quantityText: text, quantity: Number.isFinite(parsed) ? parsed : current[id].quantity, error: error || "" } }));
  }
  function remove(setter, id) { setter(current => { const next = { ...current }; delete next[id]; return next; }); }
  const itemsFor = basket => products.filter(p => basket[p.id]).map(p => ({ ...p, ...basket[p.id], error: basket[p.id].error || "" }));
  const cartItems = itemsFor(cart), posItems = itemsFor(pos);
  const subtotal = items => items.reduce((sum, i) => sum + Math.round(i.price * i.quantity), 0);
  const cartProps = { items: cartItems, subtotal: subtotal(cartItems), onQuantity: (id, text) => quantity(setCart, id, text), onRemove: id => remove(setCart, id) };
  let content;
  if (["cashier", "reports"].includes(page)) {
    content = <SalesShell page={page} onNavigate={navigate}>
      {page === "cashier" && <Cashier products={products} items={posItems} subtotal={subtotal(posItems)} onAdd={(id, value) => add(setPos, id, value)} onQuantity={(id, text) => quantity(setPos, id, text)} onRemove={id => remove(setPos, id)} onComplete={receipt => {
        const stamp = Date.now(), date = new Date().toLocaleDateString("en-CA");
        setProducts(current => current.map(p => ({ ...p, stock: Math.round((p.stock - (pos[p.id]?.quantity || 0)) * 100) / 100 })));
        setRows(current => [...receipt.items.map(i => ({ number: `TRX-${stamp}`, date, productId: i.id, productName: i.name, quantity: i.quantity, revenue: Math.round(i.price * i.quantity), cost: Math.round(i.cost * i.quantity) })), ...current]);
        setPos({});
      }} />}
      {page === "reports" && <Reports rows={rows} products={products} dates={dates} onDates={setDates} />}
    </SalesShell>;
  } else {
    content = <ShopShell store={mockData.store} count={cartItems.length} page={page} onNavigate={navigate}>
      {page === "shop" && <Shop products={products} onProduct={id => navigate("detail", id)} onAdd={(id, value) => add(setCart, id, value)} onCatalog={() => navigate("catalog")} />}
      {page === "catalog" && <Catalog products={products} onProduct={id => navigate("detail", id)} onAdd={(id, value) => add(setCart, id, value)} />}
      {page === "detail" && <ProductDetail key={productId} product={products.find(p => p.id === productId && p.active)} onBack={() => navigate("catalog")} onAdd={(id, value) => add(setCart, id, value)} />}
      {page === "cart" && <Cart {...cartProps} onCheckout={() => navigate("checkout")} onBack={() => navigate("shop")} />}
      {page === "checkout" && <Checkout {...cartProps} store={mockData.store} onBack={() => navigate("cart")} onSubmit={data => { setOrder({ ...data, number: `BC-${Date.now()}`, items: cartItems.map(i => ({ productId: i.id, quantity: i.quantity })), status: "Menunggu pembayaran", timeline: ["Pesanan diterima", "Menunggu pembayaran"] }); setCart({}); navigate("payment"); }} />}
      {page === "payment" && <Payment order={order} store={mockData.store} onTrack={() => { setTracking(null); navigate("tracking"); }} />}
      {page === "tracking" && <Tracking initialNumber={order.number} initialPhone={order === mockData.order ? "" : order.phone} order={tracking} error={trackingError} onSearch={({ number, phone }) => { if (number === order.number && phone === order.phone) { setTracking(order); setTrackingError(""); } else { setTracking(null); setTrackingError("Pesanan tidak ditemukan. Periksa nomor pesanan dan nomor telepon."); } }} />}
    </ShopShell>;
  }
  return <>{content}{notice && <div className="toast" role="status">{notice}</div>}</>;
}
