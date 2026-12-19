"use server";
import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import type { LookupFunction } from "node:net";
import type { LinkPreview } from "@/lib/chat";
import { createClient } from "@/lib/supabase/server";

const MAX_BYTES = 200_000;
const TIMEOUT_MS = 4000;
const cache = new Map<string, { at: number; value: LinkPreview | null }>();

/** Endereços que não podem ser acessados pelo servidor (rede interna, nuvem, loopback). */
function isPrivate(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224
    );
  }
  const v = ip.toLowerCase();
  if (v === "::" || v === "::1") return true;
  if (v.startsWith("::ffff:")) return isPrivate(v.slice(7));
  return v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb") || v.startsWith("ff");
}

/** Resolve o nome e recusa IP interno no momento da conexão (evita troca de DNS no meio). */
const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    const list = Array.isArray(addresses) ? addresses : [];
    const ok = list.find((a) => !isPrivate(a.address));
    if (!ok || list.some((a) => isPrivate(a.address))) return callback(new Error("blocked"), "", 0);
    if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: typeof list) => void)(null, [ok]);
    callback(null, ok.address, ok.family);
  });
};

function get(url: URL, hops: number): Promise<string | null> {
  return new Promise((resolve) => {
    if (!["http:", "https:"].includes(url.protocol) || (url.port && !["80", "443"].includes(url.port)) || url.username || url.password) {
      return resolve(null);
    }
    if (isIP(url.hostname.replace(/^\[|\]$/g, "")) && isPrivate(url.hostname.replace(/^\[|\]$/g, ""))) return resolve(null);
    const lib = url.protocol === "https:" ? https : http;
    const req = lib.get(
      url,
      {
        lookup: safeLookup,
        timeout: TIMEOUT_MS,
        headers: { "User-Agent": "BraetsLinkPreview/1.0", Accept: "text/html,application/xhtml+xml", "Accept-Language": "pt-BR,pt;q=0.9" },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location && hops < 3) {
          res.resume();
          try {
            return resolve(get(new URL(res.headers.location, url), hops + 1));
          } catch {
            return resolve(null);
          }
        }
        const type = String(res.headers["content-type"] ?? "");
        if (status !== 200 || !/text\/html|application\/xhtml/i.test(type)) {
          res.resume();
          return resolve(null);
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => {
          size += c.length;
          chunks.push(c);
          if (size > MAX_BYTES || /<\/head>/i.test(c.toString("latin1"))) res.destroy();
        });
        const done = () => resolve(Buffer.concat(chunks).subarray(0, MAX_BYTES).toString(/charset=iso-8859-1|latin1|windows-1252/i.test(type) ? "latin1" : "utf8"));
        res.on("end", done);
        res.on("close", done);
        res.on("error", () => resolve(null));
      },
    );
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(null));
    setTimeout(() => {
      req.destroy();
      resolve(null);
    }, TIMEOUT_MS + 500);
  });
}

function decode(s: string) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Math.min(parseInt(n, 16), 0x10ffff)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function meta(html: string, keys: string[]): string | undefined {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    if (!key || !keys.includes(key)) continue;
    const content = /content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i.exec(tag);
    const v = content?.[1] ?? content?.[2];
    if (v && v.trim()) return decode(v);
  }
  return undefined;
}

/**
 * Prévia de um link (RF-08 / segurança): o servidor do app busca só o título, a descrição e o
 * nome do site, sem imagens de terceiros (quem lê a conversa não é rastreado pelo site do link).
 * Não acessa endereços internos, limita tempo e tamanho e só aceita páginas HTML.
 */
export async function fetchLinkPreview(raw: string): Promise<LinkPreview | null> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (raw.length > 500) return null;
  const hit = cache.get(url.href);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.value;

  const html = await get(url, 0);
  let value: LinkPreview | null = null;
  if (html) {
    const title = meta(html, ["og:title", "twitter:title"]) ?? decode(/<title[^>]*>([^<]{1,300})<\/title>/i.exec(html)?.[1] ?? "");
    if (title) {
      value = {
        url: raw,
        title: title.slice(0, 200),
        description: meta(html, ["og:description", "twitter:description", "description"])?.slice(0, 300),
        site: (meta(html, ["og:site_name"]) ?? url.hostname.replace(/^www\./, "")).slice(0, 80),
      };
    }
  }
  if (cache.size > 500) cache.clear();
  cache.set(url.href, { at: Date.now(), value });
  return value;
}
