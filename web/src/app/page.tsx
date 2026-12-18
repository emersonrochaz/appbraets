import { redirect } from "next/navigation";
import { getProfile, homeFor } from "@/lib/session";

export default async function Home() {
  const profile = await getProfile();
  redirect(profile ? homeFor(profile) : "/entrar");
}
