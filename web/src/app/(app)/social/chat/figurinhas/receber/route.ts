import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const OK = /^(image\/(png|webp|gif|jpeg)|video\/(mp4|webm|quicktime)|audio\/(webm|ogg|mp4|x-m4a|m4a|aac|mpeg|mp3|wav|x-wav))$/;
const EXT: Record<string, string> = {
  "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/jpeg": "jpg",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
  "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/m4a": "m4a",
  "audio/aac": "aac", "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav",
};

/**
 * Destino do menu "Compartilhar" do Android (Web Share Target do app instalado). Recebe até
 * 4 arquivos, guarda numa pasta só da pessoa ("<id>/import/") e abre o editor com eles. Não lê
 * nada do WhatsApp por conta própria: só o que a pessoa escolheu compartilhar.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return NextResponse.redirect(new URL("/entrar", request.url), 303);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.redirect(new URL("/social/chat/figurinhas/importar?erro=arquivo", request.url), 303);
  }
  const files = form.getAll("arquivos").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 4);
  const paths: string[] = [];
  let skipped = 0;
  for (const f of files) {
    const type = (f.type || "").toLowerCase();
    if (!OK.test(type) || f.size > 4 * 1024 * 1024) {
      skipped++;
      continue;
    }
    const path = `${uid}/import/${crypto.randomUUID()}.${EXT[type]}`;
    const { error } = await supabase.storage.from("stickers").upload(path, f, { contentType: type });
    if (error) skipped++;
    else paths.push(path);
  }
  if (!paths.length) {
    return NextResponse.redirect(new URL(`/social/chat/figurinhas/importar?erro=${files.length ? "tipo" : "vazio"}`, request.url), 303);
  }
  const to = new URL("/social/chat/figurinhas/nova", request.url);
  to.searchParams.set("import", paths.join(","));
  if (skipped) to.searchParams.set("ignorados", String(skipped));
  return NextResponse.redirect(to, 303);
}
