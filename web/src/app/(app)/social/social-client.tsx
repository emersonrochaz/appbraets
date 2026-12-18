"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Countdown } from "@/components/countdown";
import { Confirm, errorMessage, Sheet, useToast } from "@/components/overlay";
import { Button, Notice, Panel, textareaClass } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";

/** Check-in: +10 pontos a cada 2 horas (RN10). */
export function CheckinPanel({ points, nextAt }: { points: number; nextAt: string | null }) {
  const [loading, setLoading] = useState(false);
  // Sem ler o relógio na renderização: se o horário já passou, a contagem chega a zero e libera o botão.
  const [ready, setReady] = useState(!nextAt);
  const toast = useToast();
  const router = useRouter();

  const checkin = async () => {
    setLoading(true);
    const { error } = await supabaseBrowser().rpc("do_checkin");
    setLoading(false);
    if (error) return toast(errorMessage(error), "erro");
    toast("Check-in feito: +10 pontos");
    setReady(false);
    router.refresh();
  };

  return (
    <Panel className="flex items-center justify-between gap-3">
      <div className="flex flex-col">
        <span className="text-sm text-texto-2">Seus pontos</span>
        <span className="font-display text-4xl leading-none text-sol tabular">{points}</span>
      </div>
      {ready ? (
        <Button variant="destaque" loading={loading} onClick={checkin}>
          Fazer check-in
        </Button>
      ) : (
        <span className="text-right text-sm text-texto-2">
          Próximo check-in em
          <br />
          <strong className="text-texto">
            {nextAt ? <Countdown to={nextAt} onDone={() => setReady(true)} /> : null}
          </strong>
        </span>
      )}
    </Panel>
  );
}

type Gift = { id: string; name: string; emoji: string; cost_points: number };

/** Mandar presente (RN10): debita os pontos e o presente aparece na vitrine de quem recebe. */
export function SendGift({ receiverId, receiverName, gifts, points }: { receiverId: string; receiverName: string; gifts: Gift[]; points: number }) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();

  const send = async (g: Gift) => {
    setSending(g.id);
    const { error } = await supabaseBrowser().rpc("send_gift", { p_receiver: receiverId, p_gift: g.id });
    setSending(null);
    if (error) return toast(errorMessage(error), "erro");
    toast(`${g.name} enviado para ${receiverName}`);
    setOpen(false);
    router.refresh();
  };

  return (
    <>
      <Button variant="destaque" onClick={() => setOpen(true)}>
        Mandar presente
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Presente para ${receiverName}`}>
        <p className="text-texto-2">Você tem {points} pontos. Faça check-in a cada 2 horas para ganhar mais.</p>
        <ul className="grid grid-cols-2 gap-2">
          {gifts.map((g) => (
            <li key={g.id}>
              <button
                type="button"
                disabled={g.cost_points > points || sending !== null}
                onClick={() => send(g)}
                className="flex w-full flex-col items-center gap-1 rounded-2xl bg-uva-clara p-3 disabled:opacity-40"
              >
                <span className="text-3xl" aria-hidden>{g.emoji}</span>
                <span className="font-bold">{g.name}</span>
                <span className="text-sm text-sol">{sending === g.id ? "Enviando…" : `${g.cost_points} pontos`}</span>
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}

/** Escrever depoimento (RN09). */
export function WriteTestimonial({ targetId }: { targetId: string }) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const router = useRouter();
  const submit = async () => {
    if (!text.trim()) return;
    setLoading(true);
    const { error } = await supabaseBrowser().from("testimonials").insert({ target_id: targetId, content: text.trim() });
    setLoading(false);
    if (error) return toast(errorMessage(error), "erro");
    setText("");
    toast("Depoimento publicado");
    router.refresh();
  };
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="depoimento" className="sr-only">
        Escrever depoimento
      </label>
      <textarea
        id="depoimento"
        value={text}
        maxLength={1000}
        onChange={(e) => setText(e.target.value)}
        placeholder="Escreva um depoimento"
        className={textareaClass}
      />
      <Button variant="primario" size="md" loading={loading} disabled={!text.trim()} onClick={submit} className="self-end">
        Publicar depoimento
      </Button>
    </div>
  );
}

/** Apagar depoimento: só aparece para o dono do perfil que recebeu (CA-11b). */
export function DeleteTestimonial({ id, author }: { id: string; author: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const router = useRouter();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-sm text-coral">
        Apagar
      </button>
      <Confirm
        open={open}
        title="Apagar este depoimento?"
        message={`O depoimento de ${author} some do seu perfil.`}
        confirmLabel="Apagar depoimento"
        destructive
        loading={loading}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          setLoading(true);
          const { error } = await supabaseBrowser().from("testimonials").delete().eq("id", id);
          setLoading(false);
          if (error) return toast(errorMessage(error), "erro");
          setOpen(false);
          toast("Depoimento apagado");
          router.refresh();
        }}
      />
    </>
  );
}

/** Trocar a foto do perfil. */
export function ChangePhoto({ userId }: { userId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const router = useRouter();
  const upload = async (file: File) => {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return toast("Use uma imagem PNG, JPG ou WEBP.", "erro");
    if (file.size > 2 * 1024 * 1024) return toast("A foto precisa ter até 2 MB.", "erro");
    setLoading(true);
    const supabase = supabaseBrowser();
    const path = `${userId}/foto-${Date.now()}.${file.type.split("/")[1]}`;
    const { error } = await supabase.storage.from("avatars").upload(path, file, { upsert: true, contentType: file.type });
    if (error) {
      setLoading(false);
      return toast(errorMessage(error), "erro");
    }
    const { data } = supabase.storage.from("avatars").getPublicUrl(path);
    const { error: e2 } = await supabase.rpc("set_avatar", { p_url: data.publicUrl });
    setLoading(false);
    if (e2) return toast(errorMessage(e2), "erro");
    toast("Foto trocada");
    router.refresh();
  };
  return (
    <>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      <Button variant="contorno" size="md" loading={loading} onClick={() => input.current?.click()}>
        Trocar foto
      </Button>
    </>
  );
}

/** Desativar o próprio perfil (RN00.4). */
export function DeactivateSelf({ isLeader }: { isLeader: boolean }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const router = useRouter();
  if (isLeader) {
    return <Notice>Para desativar seu perfil, passe a liderança antes, em Admin.</Notice>;
  }
  return (
    <>
      <Button variant="link" onClick={() => setOpen(true)} className="self-start text-coral">
        Desativar meu perfil
      </Button>
      <Confirm
        open={open}
        title="Desativar seu perfil?"
        message="Você some das listas e da Social. Seu cargo, pontos, equipe e histórico ficam guardados, e você pode reativar quando quiser."
        confirmLabel="Desativar perfil"
        destructive
        loading={loading}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          setLoading(true);
          const { error } = await supabaseBrowser().rpc("deactivate_self");
          setLoading(false);
          if (error) return toast(errorMessage(error), "erro");
          router.replace("/reativar");
        }}
      />
    </>
  );
}

/** Registra a visita ao perfil de outra pessoa (RN08). */
export function VisitTracker({ profileId }: { profileId: string }) {
  useEffect(() => {
    void supabaseBrowser().rpc("visit_profile", { p_profile: profileId });
  }, [profileId]);
  return null;
}
