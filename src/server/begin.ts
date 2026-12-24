import "server-only";
import type { User } from "@supabase/supabase-js";
import { clientIp, withinLimit } from "./rate-limit";
import type { asUser } from "./supabase";

/** Starts someone's conversation once they agree, giving a visitor an anonymous account. Nothing is stored before that. */
export async function beginConversation(db: Awaited<ReturnType<typeof asUser>>, user: User | null, agree: string | undefined): Promise<User | "agree" | "limit" | "employer"> {
  if (!agree) return "agree";
  if (!user) {
    if (!(await withinLimit("start:ip", await clientIp()))) return "limit";
    const { data, error } = await db.auth.signInAnonymously();
    if (error || !data.user) throw new Error("Anonymous sign-in failed");
    user = data.user;
  }
  const { error } = await db.rpc("start_conversation", { p_wording: agree });
  if (error?.code === "42501") return "employer";
  if (error) throw new Error(`Start conversation failed (${error.code})`);
  return user;
}
