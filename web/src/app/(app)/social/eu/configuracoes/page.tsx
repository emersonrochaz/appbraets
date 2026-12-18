import type { Metadata } from "next";
import Link from "next/link";
import { signOut } from "@/app/(auth)/actions";
import { TopBar } from "@/components/shell/top-bar";
import { buttonClass, Panel, SectionTitle } from "@/components/ui";
import { requireProfile } from "@/lib/session";
import { DeactivateSelf } from "../../social-client";
import { EmailForm, NameForm, PasswordForm, PrivacyForm } from "./settings-client";

export const metadata: Metadata = { title: "Configurações" };

/** Configurações da conta (RF-11). Dados privados não aparecem no perfil público. */
export default async function ConfiguracoesPage() {
  const me = await requireProfile();
  return (
    <>
      <TopBar title="Configurações" />
      <Link href="/social/eu" className="self-start text-sm font-bold">
        ← Voltar ao perfil
      </Link>

      <SectionTitle>Dados da conta</SectionTitle>
      <Panel className="flex flex-col gap-4">
        <p className="text-sm text-texto-2">
          Seu nome e e-mail não aparecem no perfil. O @usuário, o nome de exibição e o aniversário você muda em{" "}
          <Link href="/social/eu/editar">Editar perfil</Link>.
        </p>
        <NameForm current={me.name} />
      </Panel>

      <SectionTitle>E-mail</SectionTitle>
      <Panel className="flex flex-col gap-4">
        <EmailForm current={me.email} />
      </Panel>

      <SectionTitle>Senha e segurança</SectionTitle>
      <Panel className="flex flex-col gap-4">
        <PasswordForm />
      </Panel>

      <SectionTitle>Privacidade</SectionTitle>
      <Panel className="flex flex-col gap-4">
        <PrivacyForm showOnline={me.show_online} showBirthday={me.show_birthday} />
        <p className="text-sm text-texto-3">
          Quem vê suas publicações, amigos e status, bloqueios e notificações chegam com o feed, na próxima etapa.
        </p>
      </Panel>

      <SectionTitle>Ajuda</SectionTitle>
      <Panel className="flex flex-col gap-2 text-texto-2">
        <p>Algum problema no app ou com alguém da Família? Fale com o Líder ou com um Admin pelo chat.</p>
        <p className="text-sm text-texto-3">Para denunciar um perfil ou depoimento, use “Denunciar” no próprio perfil.</p>
      </Panel>

      <div className="mt-2 flex flex-col gap-3 border-t border-uva-clara pt-4">
        <form action={signOut}>
          <button type="submit" className={buttonClass("fantasma", "lg", "w-full")}>
            Sair
          </button>
        </form>
        <DeactivateSelf isLeader={me.role === "LEADER"} />
        <p className="text-sm text-texto-3">Só o Líder, os Admins e o Moderador SC podem excluir uma conta.</p>
      </div>
    </>
  );
}
