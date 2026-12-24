import "server-only";
import { asServer } from "./supabase";

/** People cannot write as the agent, so her replies are saved by the server, only for the claim it holds. */
export async function saveReply(message: string, claim: string, body: string) {
  const { error } = await asServer().rpc("save_reply", { p_message: message, p_claim: claim, p_body: body });
  if (error) throw new Error(`Save reply failed (${error.code})`);
}

export async function releaseTurn(message: string, claim: string) {
  const { error } = await asServer().rpc("release_turn", { p_message: message, p_claim: claim });
  if (error) console.error("claim not released", error.code);
}
