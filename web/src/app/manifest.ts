import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Braets",
    short_name: "Braets",
    description: "Eventos, mapa dos boxes e a Família Braets, num lugar só.",
    start_url: "/",
    display: "standalone",
    background_color: "#140C2B",
    theme_color: "#140C2B",
    lang: "pt-BR",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
