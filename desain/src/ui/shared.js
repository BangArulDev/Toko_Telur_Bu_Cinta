"use client";

import { useEffect, useRef } from "react";

export const MIN_KG = 0.25;
export const money = value => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
export const decimal = value => Number(value).toLocaleString("id-ID", { maximumFractionDigits: 2 });
export const kg = value => `${decimal(value)} kg`;
export function parseKg(value) {
  const text = String(value).trim();
  return /^\d+(,\d{1,2})?$/.test(text) ? Number(text.replace(",", ".")) : NaN;
}
export function checkKg(value, maxStock) {
  const text = String(value).trim();
  const parsed = parseKg(text);
  if (!text || !Number.isFinite(parsed)) return { parsed: NaN, error: "Isi berat dengan angka dan koma desimal, contoh 0,5." };
  if (parsed < MIN_KG) return { parsed, error: `Berat paling sedikit ${kg(MIN_KG)}.` };
  if (maxStock !== undefined && parsed > maxStock) return { parsed, error: `Stok tersedia ${kg(maxStock)}.` };
  return { parsed, error: "" };
}
export function EggArt({ large = false }) {
  return <div className={`egg-art ${large ? "large" : ""}`} role="img" aria-label="Ilustrasi telur bercangkang cokelat"><span /><span /><span /></div>;
}
export function Brand() {
  return <span className="brand"><i aria-hidden="true" /><span>Bu Cinta<small>TOKO TELUR</small></span></span>;
}
export function Button({ children, variant = "", ...props }) {
  return <button className={`button ${variant}`} {...props}>{children}</button>;
}
export function Field({ label, error, children }) {
  return <label className="field"><span>{label}</span>{children}{error && <small className="error">{error}</small>}</label>;
}
export function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    function keydown(event) {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        const nodes = [...ref.current.querySelectorAll("button,input,select,textarea,[tabindex='0']")].filter(node => !node.disabled);
        if (!nodes.length) { event.preventDefault(); return; }
        const first = nodes[0], last = nodes[nodes.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || document.activeElement === ref.current)) { event.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener("keydown", keydown);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener("keydown", keydown); previous?.focus(); };
  }, [onClose]);
  return <div className="overlay" onClick={event => { if (event.target === event.currentTarget) onClose(); }}><section className="modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}><div className="modal-head"><h2>{title}</h2><button className="icon-button" aria-label="Tutup" onClick={onClose}>×</button></div>{children}</section></div>;
}
export function Quantity({ value, onChange, max, label = "Berat (kg)" }) {
  return <Field label={label}><input aria-label={label} inputMode="decimal" value={value} onChange={event => onChange(event.target.value)} placeholder="0,5" autoComplete="off" />{max !== undefined && <small>Tersedia {kg(max)} · Minimal {kg(MIN_KG)}</small>}</Field>;
}
