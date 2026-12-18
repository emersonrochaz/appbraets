import { z } from "zod";
import type { ModTier } from "@/lib/types";

/** As 9 partes da análise (RN20), na ordem em que aparecem na tela. */
export const Analise = z.object({
  fatos: z.string().describe("1. O que o print mostra: só fatos visíveis, sem suposições."),
  regras: z
    .array(z.object({ numero: z.string(), trecho: z.string() }))
    .describe("2. Regras possivelmente violadas (número e trecho). Lista vazia se não houver violação clara."),
  gravidade: z.enum(["NENHUMA", "LEVE", "MODERADA", "GRAVE", "CRITICA"]).describe("3. Gravidade."),
  acao_sugerida: z
    .enum(["NENHUMA", "ADVERTENCIA", "MUTE", "APAGAR_MENSAGENS", "ESCALAR"])
    .describe("4. Ação dentro do limite do tier de quem pede. Se o caso pedir mais, ESCALAR."),
  mute_minutos: z.number().int().nullable().describe("Duração do mute em minutos, só quando a ação for MUTE."),
  justificativa_acao: z.string().describe("Regra ou diretriz que justifica a ação sugerida."),
  escalar: z.boolean().describe("5. Escalar?"),
  escalar_para: z.enum(["TIER_1", "TIER_2", "TIER_3", "CM"]).nullable(),
  motivo_escalar: z.string().nullable(),
  conferir_antes: z.array(z.string()).describe("6. O que falta saber antes de decidir."),
  mensagem_jogador: z.string().describe("7. Mensagem neutra e curta, em inglês, para o jogador."),
  registro_provas: z.string().describe("8. Texto pronto para colar em #mute-warn-proofs."),
  confianca: z.enum(["ALTA", "MEDIA", "BAIXA"]).describe("9. Confiança."),
  motivo_confianca: z.string().nullable(),
});
export type Analise = z.infer<typeof Analise>;

export const Resposta = z.object({
  encontrado: z.boolean().describe("false quando as regras e atualizações não respondem a dúvida."),
  resposta: z.string().describe("Resposta curta em português, baseada só nos textos dados."),
  fontes: z
    .array(z.object({ slug: z.string(), secao: z.string() }))
    .describe("Página (slug) e seção de onde veio a resposta."),
});
export type Resposta = z.infer<typeof Resposta>;

export const GRAVIDADE: Record<Analise["gravidade"], { label: string; color: string }> = {
  NENHUMA: { label: "Nenhuma", color: "#9E92C4" },
  LEVE: { label: "Leve", color: "#2CD3C4" },
  MODERADA: { label: "Moderada", color: "#FFC83D" },
  GRAVE: { label: "Grave", color: "#FF9E6B" },
  CRITICA: { label: "Crítica", color: "#FF7A6B" },
};

export const ACAO_LABEL: Record<Analise["acao_sugerida"], string> = {
  NENHUMA: "Nenhuma ação",
  ADVERTENCIA: "Advertência",
  MUTE: "Mute",
  APAGAR_MENSAGENS: "Apagar as mensagens",
  ESCALAR: "Escalar",
};

export const CONFIANCA_LABEL: Record<Analise["confianca"], string> = { ALTA: "alta", MEDIA: "média", BAIXA: "baixa" };

export type CaseAction = "NONE" | "WARNING" | "MUTE" | "DELETE_MESSAGES" | "ESCALATED";
export type CaseStatus = "ANALYZING" | "DECIDED" | "ESCALATED" | "ARCHIVED";
export type EscalationTarget = "TIER_1" | "TIER_2" | "TIER_3" | "CM";

export const CASE_ACTION_LABEL: Record<CaseAction, string> = {
  NONE: "Nenhuma",
  WARNING: "Advertência",
  MUTE: "Mute",
  DELETE_MESSAGES: "Apagar mensagens",
  ESCALATED: "Escalado",
};

export const CASE_STATUS: Record<CaseStatus, { label: string; color: string }> = {
  ANALYZING: { label: "Em análise", color: "#B794FF" },
  DECIDED: { label: "Decidido", color: "#2CD3C4" },
  ESCALATED: { label: "Escalado", color: "#FFC83D" },
  ARCHIVED: { label: "Arquivado", color: "#9E92C4" },
};

export const ESCALATION_LABEL: Record<EscalationTarget, string> = {
  TIER_1: "Tier 1",
  TIER_2: "Tier 2",
  TIER_3: "Tier 3",
  CM: "CM (Community Manager)",
};

/** Limite de mute por tier, em minutos (RN21). null = sem limite no app. Igual a public.tier_mute_limit. */
export function tierMuteLimit(tier: ModTier | null): number | null {
  if (tier === "TIER_0") return 180;
  if (tier === "TIER_1") return 720;
  return null;
}

/** Para quem escalar quando a ação passa do limite do tier. */
export function nextTier(tier: ModTier | null): EscalationTarget {
  if (tier === "TIER_0") return "TIER_1";
  if (tier === "TIER_1") return "TIER_2";
  if (tier === "TIER_2") return "TIER_3";
  return "CM";
}

export function formatMinutes(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
