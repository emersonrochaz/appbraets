"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Confirm, errorMessage, useToast } from "@/components/overlay";
import { Button } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";

export function RestoreButton({ id, slug, when }: { id: string; slug: string; when: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const toast = useToast();
  const router = useRouter();
  return (
    <>
      <Button variant="fantasma" size="md" onClick={() => setOpen(true)}>
        Restaurar
      </Button>
      <Confirm
        open={open}
        title="Restaurar esta versão?"
        message={`A página volta a ficar como estava ${when}. O texto de agora vai para o Histórico.`}
        confirmLabel="Restaurar"
        loading={loading}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          setLoading(true);
          const { error } = await supabaseBrowser().rpc("restore_article_revision", { p_revision: id });
          setLoading(false);
          if (error) return toast(errorMessage(error), "erro");
          toast("Versão restaurada");
          router.push(`/moderacao/artigo/${slug}`);
          router.refresh();
        }}
      />
    </>
  );
}
