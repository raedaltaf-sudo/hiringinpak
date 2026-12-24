import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { asUser } from "./supabase";

export type Side = "candidate" | "employer";

/** Checks the session with the auth server, not just the cookie. */
export const currentUser = cache(async () => {
  const { data } = await (await asUser()).auth.getUser();
  return data.user;
});

export async function requireUser() {
  return (await currentUser()) ?? redirect("/sign-in");
}

export async function currentSide(): Promise<Side | null> {
  const { data, error } = await (await asUser()).from("accounts").select("side").maybeSingle();
  if (error) throw new Error("Could not load the account");
  return data?.side ?? null;
}
