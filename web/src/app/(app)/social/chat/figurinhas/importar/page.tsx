import type { Metadata } from "next";
import Link from "next/link";
import { TopBar } from "@/components/shell/top-bar";
import { Notice, Panel, buttonClass } from "@/components/ui";
import { requireProfile } from "@/lib/session";

export const metadata: Metadata = { title: "Importar figurinhas" };

const ERRORS: Record<string, string> = {
  vazio: "Nenhum arquivo chegou. Tente compartilhar de novo.",
  tipo: "O arquivo compartilhado não é uma imagem, vídeo ou áudio aceito (ou passa de 4 MB).",
  arquivo: "Não deu para ler o que foi compartilhado.",
};

/**
 * Importar figurinhas do WhatsApp (RF-19). O WhatsApp não tem API pública de exportação e as
 * figurinhas sonoras não saem com o som pelo menu Compartilhar: por isso há o caminho
 * manual (imagem + áudio, ou o vídeo original), e o app avisa quando o som não veio.
 */
export default async function ImportarPage({ searchParams }: PageProps<"/social/chat/figurinhas/importar">) {
  await requireProfile();
  const { erro } = await searchParams;
  return (
    <>
      <TopBar title="Importar" />
      <Link href="/social/chat/figurinhas" className="-mt-2 text-sm font-bold">
        ← Figurinhas
      </Link>
      {typeof erro === "string" && ERRORS[erro] ? <Notice tone="error">{ERRORS[erro]}</Notice> : null}

      <Panel className="flex flex-col gap-3">
        <h2 className="font-display text-xl">Android: pelo menu Compartilhar</h2>
        <ol className="list-decimal space-y-1 pl-5 text-texto-2">
          <li>Instale o Braets na tela inicial (menu do Chrome → “Instalar app”).</li>
          <li>No WhatsApp, abra a figurinha, o vídeo ou o áudio e toque em <strong>Compartilhar</strong>.</li>
          <li>Escolha <strong>Braets</strong>. O editor abre com o arquivo; confira e salve em um pacote.</li>
        </ol>
        <Notice tone="warn">
          Figurinhas sonoras: o WhatsApp manda só a imagem para outros apps, sem o som. Quando isso acontecer o Braets avisa. Para levar o som, compartilhe o
          vídeo original (o editor tira o áudio dele) ou grave/importe o áudio no editor.
        </Notice>
      </Panel>

      <Panel className="flex flex-col gap-3">
        <h2 className="font-display text-xl">iPhone e qualquer aparelho: manual</h2>
        <ol className="list-decimal space-y-1 pl-5 text-texto-2">
          <li>No WhatsApp, salve a figurinha ou o vídeo (no iPhone: Compartilhar → Salvar em Arquivos / Salvar imagem).</li>
          <li>Abra o editor e escolha o arquivo salvo.</li>
          <li>Na aba 🔊 Som, grave sua voz, importe um áudio ou use o áudio do vídeo.</li>
        </ol>
        <Link href="/social/chat/figurinhas/nova" className={buttonClass("primario", "md")}>
          Abrir o editor
        </Link>
        <p className="text-xs text-texto-3">
          O Braets nunca acessa o armazenamento interno nem a conta do WhatsApp: só os arquivos que você escolhe compartilhar ou abrir.
        </p>
      </Panel>
    </>
  );
}
