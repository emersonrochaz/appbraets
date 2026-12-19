"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { GiftArt, RarityTag } from "@/components/gift-art";
import { errorMessage, Sheet, useToast } from "@/components/overlay";
import { Avatar, Button, buttonClass, Empty, inputClass, LockIcon, Panel, textareaClass } from "@/components/ui";
import { onDate } from "@/lib/format";
import {
  CATEGORIES,
  CATEGORY_COLOR,
  CATEGORY_LABEL,
  isLocked,
  RARITIES,
  RARITY_COLOR,
  RARITY_EFFECT,
  RARITY_LABEL,
  type CatalogGift,
  type GiftCategory,
  type GiftRarity,
} from "@/lib/gifts";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type { Role } from "@/lib/types";

export type Recipient = { id: string; username: string; nickname: string; avatar_url: string | null; role: Role; allow_gifts: boolean };
export type SentGift = {
  id: string;
  sent_at: string;
  price: number | null;
  rarity: string | null;
  category: string | null;
  name: string;
  message: string | null;
  code: string | null;
  thumb_path: string | null;
  receiver_username: string;
  receiver_nickname: string;
  receiver_avatar_url: string | null;
};
type SendResult = { user_gift_id: string; points: number; duplicate: boolean; price: number; name: string; sent_at: string };
type Sort = "preco" | "preco-desc" | "nome" | "novos";

const MESSAGE_MAX = 140;

const chip = (active: boolean) =>
  `shrink-0 rounded-full border px-3 py-1.5 text-sm font-bold ${active ? "border-lilas bg-roxo/40 text-texto" : "border-uva-clara bg-uva text-texto-2"}`;

/** Falha de rede (o pedido pode ou não ter chegado): a nova tentativa usa a mesma chave e não duplica. */
const isNetworkError = (e: { message?: string; code?: string } | null) =>
  !!e && !e.code && /fetch|network|load failed|conex/i.test(e.message ?? "");

export function GiftStore({
  catalog,
  points: initialPoints,
  meId,
  initialRecipient,
  shareToChat,
  tab,
  sent,
}: {
  catalog: CatalogGift[];
  points: number;
  meId: string;
  initialRecipient: Recipient | null;
  shareToChat: boolean;
  tab: "loja" | "enviados";
  sent: SentGift[];
}) {
  const [points, setPoints] = useState(initialPoints);
  const [recipient, setRecipient] = useState<Recipient | null>(initialRecipient);
  const [category, setCategory] = useState<GiftCategory | "TODAS">("TODAS");
  const [rarity, setRarity] = useState<GiftRarity | "TODAS">("TODAS");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("preco");
  const [onlyAffordable, setOnlyAffordable] = useState(false);
  const [selected, setSelected] = useState<CatalogGift | null>(null);

  const list = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("pt-BR");
    const out = catalog.filter(
      (g) =>
        (category === "TODAS" || g.category === category) &&
        (rarity === "TODAS" || g.rarity === rarity) &&
        (!q || g.name.toLocaleLowerCase("pt-BR").includes(q)) &&
        (!onlyAffordable || (!isLocked(g) && (g.cost_points ?? 0) <= points)),
    );
    const price = (g: CatalogGift) => g.cost_points ?? Number.MAX_SAFE_INTEGER;
    out.sort((a, b) => {
      if (sort === "preco") return price(a) - price(b) || a.sort_order - b.sort_order;
      if (sort === "preco-desc") return price(b) - price(a) || a.sort_order - b.sort_order;
      if (sort === "nome") return a.name.localeCompare(b.name, "pt-BR");
      return b.created_at.localeCompare(a.created_at) || b.sort_order - a.sort_order;
    });
    return out;
  }, [catalog, category, rarity, query, sort, onlyAffordable, points]);

  const base = recipient ? `/social/presentes?para=${recipient.username}${shareToChat ? "&conversa=1" : ""}` : "/social/presentes";

  return (
    <div className="flex flex-col gap-3">
      <nav aria-label="Presentes" className="flex border-b border-uva-clara">
        {(
          [
            ["loja", "Loja", base],
            ["enviados", "Enviados", `${base}${base.includes("?") ? "&" : "?"}aba=enviados`],
          ] as const
        ).map(([id, label, href]) => (
          <Link
            key={id}
            href={href}
            scroll={false}
            aria-current={tab === id ? "page" : undefined}
            className={`flex-1 border-b-2 pb-2.5 text-center text-sm font-bold no-underline ${
              tab === id ? "border-lilas text-texto" : "border-transparent text-texto-3"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>

      {tab === "enviados" ? (
        <SentList sent={sent} />
      ) : (
        <>
          <Panel className="flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <span className="text-sm text-texto-2">Seus pontos</span>
              <span className="font-display text-3xl leading-none text-sol tabular">{points}</span>
            </div>
            <span className="max-w-[55%] text-right text-xs text-texto-3">+10 pontos por check-in, a cada 1 hora.</span>
          </Panel>

          <RecipientPicker recipient={recipient} meId={meId} onChange={setRecipient} />

          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Classe">
            <button type="button" className={chip(category === "TODAS")} aria-pressed={category === "TODAS"} onClick={() => setCategory("TODAS")}>
              Todas
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={category === c}
                className={chip(category === c)}
                style={category === c ? { borderColor: CATEGORY_COLOR[c] } : undefined}
                onClick={() => setCategory(c)}
              >
                {c === "CASAMENTO" ? "💍 " : null}
                {CATEGORY_LABEL[c]}
              </button>
            ))}
          </div>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Raridade">
            <button type="button" className={chip(rarity === "TODAS")} aria-pressed={rarity === "TODAS"} onClick={() => setRarity("TODAS")}>
              Todas
            </button>
            {RARITIES.map((r) => (
              <button key={r} type="button" aria-pressed={rarity === r} className={chip(rarity === r)} onClick={() => setRarity(r)}>
                <span aria-hidden className="mr-1 inline-block size-2.5 rounded-full" style={{ background: RARITY_COLOR[r] }} />
                {RARITY_LABEL[r]}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <label className="sr-only" htmlFor="busca-presente">
              Buscar presente pelo nome
            </label>
            <input
              id="busca-presente"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar pelo nome"
              className={inputClass}
              autoComplete="off"
            />
            <label className="sr-only" htmlFor="ordem-presente">
              Ordenar
            </label>
            <select id="ordem-presente" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={`${inputClass} w-auto`}>
              <option value="preco">Menor preço</option>
              <option value="preco-desc">Maior preço</option>
              <option value="nome">Nome</option>
              <option value="novos">Novidades</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm text-texto-2">
            <input type="checkbox" checked={onlyAffordable} onChange={(e) => setOnlyAffordable(e.target.checked)} className="size-4 accent-[#7c3aed]" />
            Só os que dá para mandar agora
          </label>

          {list.length ? (
            <ul className="grid grid-cols-3 gap-2">
              {list.map((g) => {
                const locked = isLocked(g);
                return (
                  <li key={g.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(g)}
                      className="flex w-full flex-col items-center gap-1 rounded-2xl bg-uva p-2 text-center"
                      aria-label={`${g.name}, ${RARITY_LABEL[g.rarity]}, ${locked ? "em breve" : `${g.cost_points} pontos`}`}
                    >
                      <span className="relative w-full">
                        <GiftArt src={g.thumb_path} emoji={g.emoji} name={g.name} rarity={g.rarity} size="full" effects={!locked} className={locked ? "opacity-60" : ""} />
                        {locked ? (
                          <span className="absolute right-1 top-1 z-[3] flex size-6 items-center justify-center rounded-full bg-noite/80 text-sol">
                            <LockIcon />
                          </span>
                        ) : null}
                      </span>
                      <span className="line-clamp-2 min-h-8 text-xs font-bold leading-4">{g.name}</span>
                      <span className="text-xs font-bold" style={{ color: locked ? undefined : RARITY_COLOR[g.rarity] }}>
                        {locked ? "Em breve" : `${g.cost_points} pts`}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty>Nenhum presente com esses filtros.</Empty>
          )}

          <GiftSheet
            gift={selected}
            onClose={() => setSelected(null)}
            recipient={recipient}
            points={points}
            shareToChat={shareToChat}
            onSent={(left) => setPoints(left)}
          />
        </>
      )}
    </div>
  );
}

function RecipientPicker({ recipient, meId, onChange }: { recipient: Recipient | null; meId: string; onChange: (r: Recipient | null) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Recipient[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (recipient) return;
    const term = q.trim();
    const t = setTimeout(async () => {
      if (term.length < 2) return setResults([]);
      setSearching(true);
      const { data } = await supabaseBrowser().rpc("search_members", { p_search: term, p_limit: 12 });
      setSearching(false);
      setResults(((data ?? []) as Recipient[]).filter((u) => u.id !== meId).map((u) => ({ ...u, allow_gifts: true })));
    }, 250);
    return () => clearTimeout(t);
  }, [q, recipient, meId]);

  if (recipient) {
    return (
      <Panel className="flex items-center gap-3">
        <Avatar name={recipient.nickname} url={recipient.avatar_url} role={recipient.role} size={40} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-xs text-texto-3">Para</span>
          <strong className="truncate">{recipient.nickname}</strong>
          {!recipient.allow_gifts ? <span className="text-xs text-coral">Não está recebendo presentes.</span> : null}
        </span>
        <button type="button" onClick={() => onChange(null)} className="text-sm font-bold text-lilas">
          Trocar
        </button>
      </Panel>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="para-quem" className="text-sm font-semibold text-texto-2">
        Para quem?
      </label>
      <input
        id="para-quem"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar por nome ou @usuário"
        className={inputClass}
        autoComplete="off"
      />
      {searching ? <span className="text-xs text-texto-3">Buscando…</span> : null}
      {results.length ? (
        <ul className="flex flex-col rounded-2xl bg-uva p-1">
          {results.map((u) => (
            <li key={u.id}>
              <button
                type="button"
                onClick={() => {
                  onChange(u);
                  setQ("");
                  setResults([]);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-uva-clara"
              >
                <Avatar name={u.nickname} url={u.avatar_url} role={u.role} size={32} />
                <span className="flex min-w-0 flex-col">
                  <strong className="truncate text-sm">{u.nickname}</strong>
                  <span className="truncate text-xs text-texto-3">@{u.username}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Detalhe → confirmação → recibo. O saldo só muda depois da resposta do servidor. */
function GiftSheet({
  gift,
  onClose,
  recipient,
  points,
  shareToChat,
  onSent,
}: {
  gift: CatalogGift | null;
  onClose: () => void;
  recipient: Recipient | null;
  points: number;
  shareToChat: boolean;
  onSent: (pointsLeft: number) => void;
}) {
  const [step, setStep] = useState<"detalhe" | "confirmar" | "recibo">("detalhe");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [receipt, setReceipt] = useState<SendResult | null>(null);
  const [netError, setNetError] = useState(false);
  const key = useRef<string | null>(null);
  const toast = useToast();
  const router = useRouter();

  const close = () => {
    if (sending) return;
    setStep("detalhe");
    setMessage("");
    setReceipt(null);
    setNetError(false);
    key.current = null;
    onClose();
  };

  if (!gift) return <Sheet open={false} onClose={close} title="Presente">{null}</Sheet>;
  const locked = isLocked(gift);
  const price = gift.cost_points ?? 0;
  const enough = points >= price;

  const share = async (userGiftId: string) => {
    setSharing(true);
    const { data, error } = await supabaseBrowser().rpc("share_gift_card", { p_user_gift: userGiftId, p_client_id: crypto.randomUUID() });
    setSharing(false);
    if (error) return toast(errorMessage(error), "erro");
    router.push(`/social/chat/c/${data as string}`);
  };

  const send = async () => {
    if (!recipient) return;
    // A mesma chave vale para todas as tentativas deste envio: se a rede cair, repetir não cobra duas vezes.
    key.current ??= crypto.randomUUID();
    setSending(true);
    setNetError(false);
    const { data, error } = await supabaseBrowser().rpc("send_gift", {
      p_receiver: recipient.id,
      p_gift: gift.id,
      p_message: message.trim() || null,
      p_idempotency: key.current,
    });
    setSending(false);
    if (error) {
      if (isNetworkError(error)) return setNetError(true);
      key.current = null;
      return toast(errorMessage(error), "erro");
    }
    const r = data as SendResult;
    key.current = null;
    setReceipt(r);
    onSent(r.points);
    setStep("recibo");
    router.refresh();
    if (shareToChat) void share(r.user_gift_id);
  };

  return (
    <Sheet open onClose={close} title={step === "recibo" ? "Presente enviado!" : step === "confirmar" ? "Confirmar envio" : gift.name}>
      <div className="mx-auto w-44">
        <GiftArt
          key={step}
          src={gift.asset_path}
          emoji={gift.emoji}
          name={gift.name}
          rarity={gift.rarity}
          size="full"
          enter={step !== "confirmar"}
          effects={!locked}
          className={locked ? "opacity-70" : ""}
        />
      </div>

      {step === "detalhe" ? (
        <>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ color: CATEGORY_COLOR[gift.category], background: `${CATEGORY_COLOR[gift.category]}22` }}>
              {CATEGORY_LABEL[gift.category]}
            </span>
            <RarityTag rarity={gift.rarity} />
          </div>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-xl bg-uva-clara p-2.5">
              <dt className="text-texto-3">Preço</dt>
              <dd className="font-bold text-sol">{locked ? "Em breve" : `${price} pontos`}</dd>
            </div>
            <div className="rounded-xl bg-uva-clara p-2.5">
              <dt className="text-texto-3">Efeito</dt>
              <dd className="font-bold">{RARITY_EFFECT[gift.rarity]}</dd>
            </div>
            <div className="col-span-2 rounded-xl bg-uva-clara p-2.5">
              <dt className="text-texto-3">Seu saldo</dt>
              <dd className="font-bold">
                {points} pontos
                {!locked && enough ? <span className="font-normal text-texto-3"> · fica com {points - price}</span> : null}
              </dd>
            </div>
          </dl>
          {locked ? (
            <p className="flex items-center gap-2 rounded-xl bg-uva-clara p-3 text-sm text-texto-2">
              <span className="text-sol">
                <LockIcon />
              </span>
              Os presentes de Casamento chegam em breve e ainda não podem ser enviados.
            </p>
          ) : !recipient ? (
            <p className="text-sm text-texto-2">Escolha para quem mandar no campo “Para quem?”.</p>
          ) : !recipient.allow_gifts ? (
            <p className="text-sm text-coral">{recipient.nickname} não está recebendo presentes.</p>
          ) : (
            <>
              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-texto-2">Mensagem (opcional)</span>
                <textarea
                  value={message}
                  maxLength={MESSAGE_MAX}
                  rows={2}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={`Um recado para ${recipient.nickname}`}
                  className={textareaClass}
                />
                <span className="self-end text-xs text-texto-3 tabular">
                  {message.length}/{MESSAGE_MAX}
                </span>
              </label>
              {enough ? (
                <Button variant="destaque" onClick={() => setStep("confirmar")}>
                  Mandar para {recipient.nickname}
                </Button>
              ) : (
                <p className="text-sm text-coral">Faltam {price - points} pontos. Faça check-in a cada 1 hora para juntar mais.</p>
              )}
            </>
          )}
        </>
      ) : null}

      {step === "confirmar" && recipient ? (
        <>
          <p className="text-center text-texto-2">
            Mandar <strong className="text-texto">{gift.name}</strong> para <strong className="text-texto">{recipient.nickname}</strong> por{" "}
            <strong className="text-sol">{price} pontos</strong>?
          </p>
          {message.trim() ? <p className="text-center text-sm italic text-texto-2">“{message.trim()}”</p> : null}
          {netError ? (
            <p className="rounded-xl bg-uva-clara p-3 text-sm text-coral" role="alert">
              A conexão caiu. Toque em Confirmar de novo: se o primeiro envio chegou, ele não será repetido nem cobrado outra vez.
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button
              variant="fantasma"
              className="flex-1"
              disabled={sending}
              onClick={() => {
                key.current = null;
                setNetError(false);
                setStep("detalhe");
              }}
            >
              Voltar
            </Button>
            <Button variant="destaque" className="flex-1" loading={sending} onClick={send}>
              Confirmar
            </Button>
          </div>
        </>
      ) : null}

      {step === "recibo" && receipt && recipient ? (
        <>
          <p className="text-center text-texto-2">
            <strong className="text-texto">{receipt.name}</strong> chegou para <strong className="text-texto">{recipient.nickname}</strong>.
          </p>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-xl bg-uva-clara p-2.5">
              <dt className="text-texto-3">Pago</dt>
              <dd className="font-bold text-sol">{receipt.price} pontos</dd>
            </div>
            <div className="rounded-xl bg-uva-clara p-2.5">
              <dt className="text-texto-3">Saldo agora</dt>
              <dd className="font-bold">{receipt.points} pontos</dd>
            </div>
          </dl>
          {receipt.duplicate ? <p className="text-center text-xs text-texto-3">Esse envio já tinha sido feito; nada foi cobrado de novo.</p> : null}
          <Button variant="primario" loading={sharing} onClick={() => share(receipt.user_gift_id)}>
            Mostrar no chat
          </Button>
          <div className="flex gap-2">
            <Link href={`/social/perfil/${recipient.username}?aba=presentes`} className={buttonClass("fantasma", "md", "flex-1")}>
              Ver no perfil
            </Link>
            <Button variant="fantasma" size="md" className="flex-1" onClick={close}>
              Mandar outro
            </Button>
          </div>
        </>
      ) : null}
    </Sheet>
  );
}

function SentList({ sent }: { sent: SentGift[] }) {
  if (!sent.length) return <Empty>Os presentes que você mandar aparecem aqui.</Empty>;
  return (
    <ul className="flex flex-col">
      {sent.map((g) => (
        <li key={g.id} className="flex items-center gap-3 border-b border-uva-clara py-3">
          <GiftArt src={g.thumb_path} name={g.name} rarity={g.rarity} size={56} effects={false} />
          <span className="flex min-w-0 flex-1 flex-col">
            <strong className="truncate">{g.name}</strong>
            <span className="truncate text-sm text-texto-2">
              para{" "}
              <Link href={`/social/perfil/${g.receiver_username}`} className="font-bold">
                {g.receiver_nickname}
              </Link>
            </span>
            {g.message ? <span className="truncate text-xs italic text-texto-3">“{g.message}”</span> : null}
          </span>
          <span className="flex flex-col items-end gap-1 text-xs text-texto-3">
            <RarityTag rarity={g.rarity} />
            {g.price != null ? <span className="font-bold text-sol">{g.price} pts</span> : null}
            <span>{onDate(g.sent_at).replace(/^em /, "")}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
