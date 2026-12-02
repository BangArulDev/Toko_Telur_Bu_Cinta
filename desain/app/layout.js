import "./globals.css";

export const metadata = {
  title: "Toko Telur Bu Cinta",
  description: "Toko telur segar, kasir, pengelolaan stok, dan pesanan online.",
};

export const viewport = {
  themeColor: "#f7f5ed",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
