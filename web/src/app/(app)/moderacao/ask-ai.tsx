"use client";
import Link from "next/link";
import { useState } from "react";
import { Sheet } from "@/components/overlay";
import { Button, Notice, textareaClass } from "@/components/ui";

type Answer = { encontrado: boolean; resposta: string; fontes: { slug: string; secao: string; titulo?: string }[] };

/** "Perguntar à IA" (RN19): resposta curta com a fonte. */
export function AskAI() {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ask = async () => {
    setLoading(true);
    setError(null);
    setAnswer(null);
    try {
      const res = await fetch("/api/moderacao/perguntar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Não deu para perguntar agora.");
      else setAnswer(data);
    } catch {
      setError("Sem conexão. Tente de novo em instantes.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Button variant="contorno" onClick={() => setOpen(true)}>
        Perguntar à IA
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Perguntar à IA">
        <label htmlFor="duvida" className="text-sm font-semibold text-texto-2">
          Qual é a dúvida do jogador?
        </label>
        <textarea
          id="duvida"
          value={question}
          maxLength={1000}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ex.: Como funciona a Ilha do Clube?"
          className={textareaClass}
        />
        <Button loading={loading} disabled={question.trim().length < 3} onClick={ask}>
          {loading ? "Procurando nas regras…" : "Perguntar"}
        </Button>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {answer ? (
          <div className="flex flex-col gap-2 rounded-2xl bg-uva-clara p-4">
            <p className="whitespace-pre-line">
              {answer.encontrado ? answer.resposta : "Não encontrei isso nas regras nem nas atualizações."}
            </p>
            {answer.encontrado && answer.fontes.length ? (
              <p className="text-sm text-texto-2">
                Fonte:{" "}
                {answer.fontes.map((f, i) => (
                  <span key={i}>
                    {i > 0 ? "; " : ""}
                    <Link href={`/moderacao/artigo/${f.slug}`} onClick={() => setOpen(false)}>
                      {f.titulo ?? f.slug} › {f.secao}
                    </Link>
                  </span>
                ))}
              </p>
            ) : null}
            <p className="text-xs text-texto-3">Resposta da IA. Confira na fonte antes de responder ao jogador.</p>
          </div>
        ) : null}
      </Sheet>
    </>
  );
}
