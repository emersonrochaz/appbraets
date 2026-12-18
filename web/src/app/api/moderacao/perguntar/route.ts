import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { answerQuestion } from "@/lib/moderation/ai";
import { loadArticles, modGuard } from "@/lib/moderation/server";

export const maxDuration = 120;

const Body = z.object({ question: z.string().trim().min(3, "Escreva a dúvida.").max(1000) });

/** "Perguntar à IA" da Consulta (RN19). */
export async function POST(request: NextRequest) {
  const guard = await modGuard();
  if ("error" in guard) return guard.error;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Escreva a dúvida." }, { status: 400 });

  const articles = await loadArticles();
  const result = await answerQuestion(parsed.data.question, articles);
  if (!result.ok) return NextResponse.json({ error: result.message }, { status: 502 });

  const titles = new Map(articles.map((a) => [a.slug, a.title]));
  return NextResponse.json({
    ...result.answer,
    fontes: result.answer.fontes
      .filter((f) => titles.has(f.slug))
      .map((f) => ({ ...f, titulo: titles.get(f.slug) })),
  });
}
