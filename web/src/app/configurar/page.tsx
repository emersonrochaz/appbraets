import type { Metadata } from "next";

export const metadata: Metadata = { title: "Configurar" };

// Aparece enquanto o arquivo .env.local não tem as chaves do Supabase.
export default function ConfigurarPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col justify-center gap-4 px-5 pt-[calc(env(safe-area-inset-top)+2.5rem)] pb-[calc(env(safe-area-inset-bottom)+2.5rem)]">
      <h1 className="font-display text-[48px] leading-none text-sol">Braets</h1>
      <p className="text-lg">Falta ligar o app ao Supabase.</p>
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-texto-2">
        <li>Crie um projeto gratuito em supabase.com.</li>
        <li>Rode os arquivos de supabase/migrations no SQL Editor, na ordem.</li>
        <li>Copie .env.example para .env.local e preencha a URL e as chaves.</li>
        <li>Reinicie o app.</li>
      </ol>
      <p className="text-sm text-texto-3">O passo a passo completo está no README do repositório.</p>
    </main>
  );
}
