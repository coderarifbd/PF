import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "আমার হিসাব — ব্যক্তিগত আয়-ব্যয়",
    short_name: "আমার হিসাব",
    description: "ব্যক্তিগত আয়, ব্যয়, দেনা-পাওনা ও সঞ্চয়ের সহজ বাংলা অ্যাপ",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0f766e",
    lang: "bn",
    icons: [
      {
        src: "/icons/icon-192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
