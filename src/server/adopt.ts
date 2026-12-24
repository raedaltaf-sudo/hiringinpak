import "server-only";
import { asServer } from "./supabase";

/** Call only after this browser's session proves `visitor` and an email code proves `account`. */
export async function moveConversation(visitor: string, account: string) {
  const { data, error } = await asServer().rpc("adopt_conversation", { p_from: visitor, p_to: account });
  if (error) throw new Error(`Move conversation failed (${error.code})`);
  return data as boolean;
}
