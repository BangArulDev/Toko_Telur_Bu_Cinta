import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Toko Telur Bu Cinta",
    short_name: "Toko Bu Cinta",
    description: "Belanja telur segar pilihan langsung dari Toko Telur Bu Cinta.",
    start_url: "/",
    display: "standalone",
    background_color: "#FBF5EC",
    theme_color: "#4A2E1B",
    lang: "id",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
