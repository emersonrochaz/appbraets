"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage, useToast } from "@/components/overlay";
import { Button } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/browser";

export function RequestActions({ userId, incoming }: { userId: string; incoming: boolean }) {
  const [loading, setLoading] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();
  const call = async (key: string, fn: string, args: Record<string, unknown>, msg: string) => {
    setLoading(key);
    const { error } = await supabaseBrowser().rpc(fn, args);
    setLoading(null);
    if (error) return toast(errorMessage(error), "erro");
    toast(msg);
    router.refresh();
  };
  if (!incoming) {
    return (
      <Button size="md" variant="fantasma" loading={loading === "c"} onClick={() => call("c", "remove_friend", { p_user: userId }, "Pedido cancelado")}>
        Cancelar
      </Button>
    );
  }
  return (
    <span className="flex gap-2">
      <Button size="md" variant="fantasma" loading={loading === "n"} onClick={() => call("n", "respond_friend_request", { p_user: userId, p_accept: false }, "Pedido recusado")}>
        Recusar
      </Button>
      <Button size="md" loading={loading === "y"} onClick={() => call("y", "respond_friend_request", { p_user: userId, p_accept: true }, "Agora vocês são amigos")}>
        Aceitar
      </Button>
    </span>
  );
}
