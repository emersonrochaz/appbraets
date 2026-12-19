"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage, useToast } from "@/components/overlay";
import { Button } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";

export function JoinButton({ code }: { code: string }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const toast = useToast();
  return (
    <Button
      className="w-full"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        const { data, error } = await supabaseBrowser().rpc("join_group", { p_code: code });
        if (error) {
          setBusy(false);
          toast(errorMessage(error), "erro");
          return;
        }
        router.replace(`/social/chat/c/${data as string}`);
      }}
    >
      Entrar no grupo
    </Button>
  );
}
