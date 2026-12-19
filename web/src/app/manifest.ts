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
    // Bræts Stickers+: aparecer no menu "Compartilhar" do Android (app instalado) para importar
    // figurinhas, imagens, vídeos e áudios de outros apps, como o WhatsApp.
    share_target: {
      action: "/social/chat/figurinhas/receber",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: "title",
        text: "text",
        files: [{ name: "arquivos", accept: ["image/webp", "image/png", "image/gif", "image/jpeg", "video/mp4", "video/webm", "audio/*", ".webp", ".opus", ".ogg", ".m4a", ".mp3"] }],
      },
    },
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
