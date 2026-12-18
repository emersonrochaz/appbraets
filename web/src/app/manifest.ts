import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Braets",
    short_name: "Braets",
    description: "Eventos, mapa dos boxes e a Família Braets, num lugar só.",
    start_url: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#140C2B",
    lang: "pt-BR",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
