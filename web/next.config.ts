import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  async headers() {
    // Figurinhas oficiais: arquivos fixos, guardados no aparelho por uma semana.
    return [{ source: "/figurinhas/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] }];
  },
  partialPrefetching: true,
  experimental: {
    // Todas as telas dependem de quem está logado; só valida navegação instantânea onde a tela pedir.
    instantInsights: { validationLevel: "manual-warning" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
