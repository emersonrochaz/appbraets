import type { Metadata } from "next";
import { TopBar } from "@/components/shell/top-bar";
import { requireMember } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { BoxClient, type BoxMark } from "./box-client";
import { EventTabs } from "../eventos/event-tabs";

export const metadata: Metadata = { title: "BOX" };

export default async function BoxPage() {
  await requireMember();
  const supabase = await createClient();
  const { data: stats } = await supabase.rpc("home_stats");
  const s = stats as { cycle_started_at: string; next_cycle_at: string };
  const { data } = await supabase
    .from("cycle_boxes")
    .select("box_number, coord_x, coord_y, created_at, users:found_by(nickname)")
    .eq("cycle_started_at", s.cycle_started_at)
    .order("created_at", { ascending: true });

  return (
    <>
      <TopBar title="BOX" />
      <EventTabs active="box" />
      <BoxClient
        cycleStart={s.cycle_started_at}
        nextCycle={s.next_cycle_at}
        initial={(data ?? []) as unknown as BoxMark[]}
      />
    </>
  );
}
