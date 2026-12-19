"use server";
import { SUPABASE_URL, serverEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type UploadFamily = "image" | "gif" | "video" | "audio" | "doc";

/**
 * Confere o tipo REAL de um arquivo que acabou de subir para o Storage (pelos primeiros bytes,
 * não pela extensão nem pelo tipo que o navegador declarou) e registra o arquivo para poder ser
 * usado numa mensagem ou figurinha (RF-10, RNF Segurança). Arquivo que não confere é apagado.
 */
export async function verifyUpload(bucket: "chat" | "stickers", path: string, expected: UploadFamily[]): Promise<{ error?: string; family?: UploadFamily }> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (!uid) return { error: "Entre de novo." };
  if (bucket !== "chat" && bucket !== "stickers") return { error: "Destino inválido." };
  const root = path.split("/")[0];
  if (root !== uid) {
    if (!(bucket === "stickers" && root === "oficial")) return { error: "Esse arquivo não é seu." };
    const { data: staff } = await supabase.rpc("is_staff");
    if (!staff) return { error: "Só a staff publica figurinhas oficiais." };
  }

  const admin = createAdminClient();
  const { serviceKey } = serverEnv();
  let head: Uint8Array;
  let declared = "";
  try {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`, {
      headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, Range: "bytes=0-63" },
      cache: "no-store",
    });
    if (!res.ok || !res.body) return { error: "O arquivo não chegou ao servidor. Tente de novo." };
    declared = (res.headers.get("content-type") ?? "").toLowerCase();
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < 64) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.length;
    }
    await reader.cancel().catch(() => {});
    head = new Uint8Array(total);
    let o = 0;
    for (const c of chunks) {
      head.set(c, o);
      o += c.length;
    }
  } catch {
    return { error: "Não deu para conferir o arquivo. Tente de novo." };
  }

  const family = sniff(head.subarray(0, 64), declared);
  if (!family || !expected.includes(family)) {
    await admin.storage.from(bucket).remove([path]);
    return { error: family ? "O tipo do arquivo não confere com o que foi escolhido." : "Tipo de arquivo não aceito." };
  }
  const { error } = await admin.rpc("register_upload", { p_bucket: bucket, p_path: path, p_owner: uid, p_family: family });
  if (error) {
    await admin.storage.from(bucket).remove([path]);
    return { error: error.message };
  }
  return { family };
}

/** Tira do Storage arquivos do chat ("chat:caminho" / "stickers:caminho") que o banco confirma que ninguém usa. */
export async function removeChatFiles(paths: string[]): Promise<void> {
  if (!Array.isArray(paths) || !paths.length) return;
  const supabase = await createClient();
  const { data } = await supabase.rpc("unused_files", { p_paths: paths.slice(0, 200) });
  const ok = (data ?? []) as string[];
  if (!ok.length) return;
  const admin = createAdminClient();
  for (const bucket of ["chat", "stickers"] as const) {
    // Caminhos com "/" na frente são figurinhas oficiais do próprio app (public/), não do Storage.
    const list = ok
      .filter((p) => p.startsWith(`${bucket}:`))
      .map((p) => p.slice(bucket.length + 1))
      .filter((p) => !p.startsWith("/"));
    if (list.length) await admin.storage.from(bucket).remove(list);
  }
}

function sniff(b: Uint8Array, declared: string): UploadFamily | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((x, k) => b[i + k] === x);
  const ascii = (i: number, s: string) => [...s].every((ch, k) => b[i + k] === ch.charCodeAt(0));
  const audioOr = (other: UploadFamily): UploadFamily => (declared.startsWith("audio/") ? "audio" : other);
  if (at(0, 0xff, 0xd8, 0xff)) return "image";
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return "image";
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return "image";
  if (ascii(0, "GIF8")) return "gif";
  if (ascii(4, "ftyp")) {
    const brand = String.fromCharCode(...b.subarray(8, 12));
    if (brand.startsWith("M4A") || brand.startsWith("M4B")) return "audio";
    if (brand.startsWith("heic") || brand.startsWith("heix") || brand.startsWith("mif1")) return null;
    return audioOr("video");
  }
  if (at(0, 0x1a, 0x45, 0xdf, 0xa3)) return audioOr("video");
  if (ascii(0, "OggS")) return "audio";
  if (ascii(0, "ID3") || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "audio";
  if (ascii(0, "RIFF") && ascii(8, "WAVE")) return "audio";
  if (ascii(0, "%PDF")) return "doc";
  if (at(0, 0x50, 0x4b, 0x03, 0x04)) return "doc";
  if (at(0, 0xd0, 0xcf, 0x11, 0xe0)) return "doc";
  if ((declared.startsWith("text/plain") || declared.startsWith("text/csv")) && !b.includes(0)) return "doc";
  return null;
}
