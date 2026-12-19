/**
 * `delete_post` e `purge_old_posts` (0025) devolvem os arquivos a apagar; os que não estão
 * no bucket `posts` vêm com o bucket na frente ("reels:caminho"). Separa por bucket.
 */
export function filesByBucket(list: string[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const f of list) {
    if (!f || f.startsWith("/")) continue;
    const m = /^(reels):(.+)$/.exec(f);
    const bucket = m ? m[1] : "posts";
    const path = m ? m[2] : f;
    out.set(bucket, [...(out.get(bucket) ?? []), path]);
  }
  return out;
}
