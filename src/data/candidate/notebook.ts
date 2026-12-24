import "server-only";
import type { Fact, Notebook, Preferences } from "@/agents/sana/tools";
import type { asUser } from "@/server/supabase";

export type Client = Awaited<ReturnType<typeof asUser>>;
const DUPLICATE = "23505";

/** Keeps the message out of logs: database errors can contain what the person wrote. */
export function check(error: { code?: string } | null, action: string, ignore?: string) {
  if (error && error.code !== ignore) throw new Error(`${action} failed (${error.code ?? "unknown"})`);
}

export async function candidateId(db: Client) {
  const { data, error } = await db.from("candidates").select("id").maybeSingle();
  check(error, "Load candidate");
  return data?.id as string | undefined;
}

export async function draftId(db: Client) {
  const { data, error } = await db.rpc("current_draft");
  check(error, "Open draft");
  return data as string;
}

/** Sana's notes, written as the signed-in person, so the database rules apply to her too. */
export function databaseNotebook(db: Client, candidate: string, conversation: string): Notebook {
  return {
    async addFact(fact: Fact) {
      const { error } = await db.from("profile_items").insert({ profile_id: await draftId(db), ...fact });
      check(error, "Save fact", DUPLICATE);
    },
    async removeFact(statement) {
      const { data, error } = await db.from("profile_items").delete().eq("profile_id", await draftId(db)).eq("body", statement).select("id");
      check(error, "Remove fact");
      return Boolean(data?.length);
    },
    async setPreferences(change: Partial<Preferences>) {
      const { error } = await db.from("profile_preferences").update(change).eq("profile_id", await draftId(db));
      check(error, "Save preferences");
    },
    async addPrivateNote(body) {
      check((await db.from("candidate_private_notes").insert({ candidate_id: candidate, body })).error, "Save note");
    },
    async blockCompany(company_name) {
      check((await db.from("company_blocks").insert({ candidate_id: candidate, company_name })).error, "Block company", DUPLICATE);
    },
    async finish(headline, summary) {
      check((await db.from("candidate_profiles").update({ headline, summary }).eq("id", await draftId(db))).error, "Save summary");
      check((await db.from("conversations").update({ ready_at: new Date().toISOString() }).eq("id", conversation)).error, "Mark ready");
    },
    async askForPerson(reason) {
      check((await db.from("handoffs").insert({ candidate_id: candidate, reason })).error, "Ask for a person");
    },
  };
}
