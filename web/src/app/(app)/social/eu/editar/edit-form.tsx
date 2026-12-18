"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { errorMessage, useToast } from "@/components/overlay";
import { Avatar, Button, Field, inputClass, Notice, textareaClass } from "@/components/ui";
import { compressImage } from "@/lib/image";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { AVAILABILITY_LABEL, type Availability, type Role } from "@/lib/types";

type Me = {
  id: string;
  nickname: string;
  username: string;
  avatar_url: string | null;
  role: Role;
  bio: string;
  status_text: string;
  birth_date: string;
  instagram: string;
  game_tag: string;
  external_link: string;
  availability: Availability;
  username_changed_at: string | null;
};

const DAY = 24 * 60 * 60 * 1000;

/** Editar perfil (RF-10). Cargo, equipe e selos não aparecem aqui: só a administração muda. */
export function EditProfileForm({ me }: { me: Me }) {
  const [v, setV] = useState(me);
  const [avatar, setAvatar] = useState(me.avatar_url);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const router = useRouter();
  const set = <K extends keyof Me>(k: K, value: Me[K]) => setV((x) => ({ ...x, [k]: value }));

  // Data em que o @usuário pode ser trocado de novo (uma troca a cada 30 dias).
  const [usernameLockedUntil] = useState(() => {
    if (!me.username_changed_at) return null;
    const until = new Date(new Date(me.username_changed_at).getTime() + 30 * DAY);
    return until.getTime() > Date.now() ? until : null;
  });

  const uploadPhoto = async (file: File) => {
    setPhotoLoading(true);
    try {
      const small = await compressImage(file, 640, 0.85);
      const supabase = supabaseBrowser();
      const path = `${me.id}/foto-${Date.now()}.${small.type === "image/webp" ? "webp" : "jpg"}`;
      const { error: upErr } = await supabase.storage.from("avatars").upload(path, small, { contentType: small.type });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      const { error: e2 } = await supabase.rpc("set_avatar", { p_url: data.publicUrl });
      if (e2) throw e2;
      // Apaga as fotos antigas da pasta para não ocupar espaço.
      const { data: files } = await supabase.storage.from("avatars").list(me.id, { limit: 100 });
      const old = (files ?? []).map((f) => `${me.id}/${f.name}`).filter((n) => n !== path);
      if (old.length) await supabase.storage.from("avatars").remove(old);
      setAvatar(data.publicUrl);
      toast("Foto trocada");
      router.refresh();
    } catch (e) {
      toast(errorMessage(e), "erro");
    } finally {
      setPhotoLoading(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const supabase = supabaseBrowser();
    const { error: e1 } = await supabase.rpc("update_my_profile", {
      p_nickname: v.nickname,
      p_username: v.username,
      p_bio: v.bio,
      p_birth_date: v.birth_date,
      p_instagram: v.instagram,
      p_game_tag: v.game_tag,
      p_external_link: v.external_link,
    });
    if (e1) {
      setSaving(false);
      return setError(errorMessage(e1));
    }
    const calls = [];
    if (v.status_text.trim() !== me.status_text.trim()) calls.push(supabase.rpc("set_status", { p_text: v.status_text }));
    if (v.availability !== me.availability) calls.push(supabase.rpc("set_availability", { p_value: v.availability }));
    const results = await Promise.all(calls);
    setSaving(false);
    const failed = results.find((r) => r.error);
    if (failed?.error) return setError(errorMessage(failed.error));
    toast("Perfil salvo");
    router.push("/social/eu");
    router.refresh();
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <div className="flex items-center gap-4 rounded-3xl bg-uva p-4">
        <Avatar name={v.nickname} url={avatar} role={me.role} size={88} />
        <div className="flex flex-col gap-2">
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void uploadPhoto(f);
            }}
          />
          <Button variant="contorno" size="md" loading={photoLoading} onClick={() => input.current?.click()}>
            Trocar foto
          </Button>
          <span className="text-xs text-texto-3">A foto é reduzida no celular antes de enviar.</span>
        </div>
      </div>

      <Field label="Nome de exibição">
        <input value={v.nickname} maxLength={50} required onChange={(e) => set("nickname", e.target.value)} className={inputClass} />
      </Field>
      <Field
        label="Nome de usuário"
        hint={
          usernameLockedUntil
            ? `Você trocou há pouco. A próxima troca fica liberada em ${usernameLockedUntil.toLocaleDateString("pt-BR")}.`
            : "Pode trocar uma vez a cada 30 dias. Links antigos do seu perfil param de funcionar."
        }
      >
        <div className="flex items-center gap-1">
          <span className="text-texto-3">@</span>
          <input
            value={v.username}
            maxLength={50}
            required
            disabled={!!usernameLockedUntil}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => set("username", e.target.value.replace(/\s/g, ""))}
            className={`${inputClass} disabled:opacity-60`}
          />
        </div>
      </Field>
      <Field label={`Biografia (${v.bio.length}/200)`}>
        <textarea value={v.bio} maxLength={200} onChange={(e) => set("bio", e.target.value)} placeholder="Conte um pouco sobre você" className={textareaClass} />
      </Field>
      <Field label={`Status (${v.status_text.length}/60)`} hint="Aparece acima da sua foto e some depois de 24 horas.">
        <input value={v.status_text} maxLength={60} onChange={(e) => set("status_text", e.target.value)} className={inputClass} />
      </Field>
      <Field label="Disponibilidade">
        <select value={v.availability} onChange={(e) => set("availability", e.target.value as Availability)} className={inputClass}>
          {(["ONLINE", "AWAY", "DND", "PLAYING", "INVISIBLE"] as Availability[]).map((a) => (
            <option key={a} value={a}>
              {AVAILABILITY_LABEL[a]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Aniversário">
        <input type="date" value={v.birth_date} required onChange={(e) => set("birth_date", e.target.value)} className={inputClass} />
      </Field>
      <Field label="Instagram">
        <div className="flex items-center gap-1">
          <span className="text-texto-3">@</span>
          <input
            value={v.instagram}
            maxLength={31}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => set("instagram", e.target.value)}
            className={inputClass}
          />
        </div>
      </Field>
      <Field label="TAG no Sunday City">
        <input value={v.game_tag} maxLength={50} required onChange={(e) => set("game_tag", e.target.value)} className={inputClass} />
      </Field>
      <Field label="Link externo">
        <input
          inputMode="url"
          value={v.external_link}
          maxLength={200}
          placeholder="https://"
          autoCapitalize="none"
          onChange={(e) => set("external_link", e.target.value)}
          className={inputClass}
        />
      </Field>

      <Notice>Cargo, equipe e selos são definidos pela administração.</Notice>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button type="submit" loading={saving}>
        Salvar perfil
      </Button>
    </form>
  );
}
