import "server-only";
import { withBrand } from "@/i18n/request";
import messages from "@/messages/en.json";
import { check, type Client, databaseNotebook } from "@/data/candidate/notebook";
import { loadConversation } from "@/data/candidate/conversation";
import { notesFor } from "@/data/candidate/profile";
import { ai } from "@/providers/ai";
import { releaseTurn, saveReply } from "@/server/replies";
import { recordAiCall } from "@/server/spend";
import { promptVersion, sanaPrompt } from "./prompt";
import { speakThenNote } from "./call";
import { sanaTools } from "./tools";

const text = withBrand(messages.talk);
export const instructions = sanaPrompt(text.greeting);

/**
 * Answers one message. The caller holds the claim, so nobody else is answering it.
 * The reply is saved even if the person has gone offline. If anything fails, the
 * claim is released so that the same message can be tried again.
 */
export async function answer(db: Client, candidate: string, messageId: string, claim: string, call: boolean, onText: (text: string) => void) {
  const provider = ai();
  const started = Date.now();
  let recorded = false;
  try {
    const [conversation, cv, notes] = await Promise.all([
      loadConversation(db), db.from("cv_texts").select("body").maybeSingle(), notesFor(db),
    ]);
    check(cv.error, "Load CV text");
    const cvText = (cv.data?.body as string | undefined) ?? null;
    const history = conversation!.messages;
    const input = {
      instructions, cv: cvText, notes,
      turns: history.map((m) => ({ from: m.author === "candidate" ? "person" as const : "agent" as const, text: m.body })),
      tools: sanaTools(databaseNotebook(db, candidate, conversation!.id), history.filter((m) => m.author === "candidate").map((m) => m.body), cvText),
      signal: AbortSignal.timeout(100_000),
    };
    const run = call ? speakThenNote(provider, input) : provider.converse(input);
    let reply = "";
    let step = await run.next();
    while (!step.done) {
      reply += step.value;
      onText(step.value);
      step = await run.next();
    }
    const { outcome, usage } = step.value;
    await recordAiCall({ message: messageId, purpose: call ? "call" : "conversation", provider: provider.name, promptVersion, outcome, usage, started });
    recorded = true;
    if (outcome === "refused") reply = text.refused;
    reply = reply.trim().slice(0, 8000);
    if (!reply) throw new Error("Empty reply");
    await saveReply(messageId, claim, reply);
    return reply;
  } catch (error) {
    if (!recorded) {
      await recordAiCall({
        message: messageId, purpose: "conversation", provider: provider.name, promptVersion, outcome: "failed", started,
        usage: { model: "unknown", input: 0, cached: 0, output: 0, costMicros: 0 },
      });
    }
    await releaseTurn(messageId, claim);
    throw error;
  }
}
