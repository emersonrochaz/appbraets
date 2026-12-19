"use server";

import { randomUUID, randomInt } from "node:crypto";
import { buildChallenge, parseRules, type ChallengeKind, type Question } from "@/lib/blackjack/engine";
import type { LeagueHome } from "@/lib/blackjack/league";
import { requireMember } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type OpenedAttempt = {
  id: string;
  kind: ChallengeKind;
  status: "OPEN" | "DONE" | "EXPIRED";
  questions: Question[];
  expires_at: string;
  total: number;
  correct: number | null;
  passed: boolean | null;
  given: string[] | null;
  answers: string[] | null;
  existing: boolean;
};

const rng = () => randomInt(0, 2 ** 32) / 2 ** 32;

/**
 * Abre um desafio: as questões são geradas aqui no servidor com as regras configuradas e o
 * gabarito vai direto para o banco (chave de serviço). A tela recebe só as questões. Se já
 * houver um desafio aberto (ou o do dia já tiver sido feito), o banco devolve esse mesmo.
 */
export async function openChallenge(kind: ChallengeKind): Promise<{ attempt?: OpenedAttempt; error?: string }> {
  if (!["DAILY", "STRATEGY", "SIMULATOR"].includes(kind)) return { error: "Desafio inválido." };
  const profile = await requireMember();
  const supabase = await createClient();
  const { data: home } = await supabase.rpc("league_home");
  const league = home as LeagueHome | null;
  if (!league?.visible) return { error: "A Liga ainda não abriu." };
  const { questions, answers } = buildChallenge(kind, parseRules(league.rules), rng, () => randomUUID());
  const { data, error } = await createAdminClient().rpc("league_open_attempt", {
    p_user: profile.id,
    p_kind: kind,
    p_questions: questions,
    p_answers: answers,
  });
  if (error) return { error: error.message || "Não foi possível abrir o desafio." };
  return { attempt: data as OpenedAttempt };
}
