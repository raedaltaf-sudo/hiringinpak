import type { AiProvider } from "@/providers/ai";

/**
 * One turn on a call. The reply is spoken as soon as it is written, and the notes are
 * saved while the person is listening to it. If saving fails, the reply still counts:
 * the next turn sees the whole conversation and saves what is missing.
 */
export async function* speakThenNote(provider: AiProvider, input: Parameters<AiProvider["converse"]>[0]): ReturnType<AiProvider["converse"]> {
  let reply = "";
  const speaking = provider.converse({ ...input, stage: "reply" });
  let step = await speaking.next();
  while (!step.done) {
    reply += step.value;
    yield step.value;
    step = await speaking.next();
  }
  const { outcome, usage } = step.value;
  if (outcome !== "ok" || !reply.trim()) return { outcome, usage };
  try {
    const noting = provider.converse({ ...input, stage: { notes: reply } });
    let note = await noting.next();
    while (!note.done) note = await noting.next();
    const more = note.value.usage;
    for (const key of ["input", "cached", "output", "costMicros"] as const) usage[key] += more[key];
  } catch (error) {
    console.error("notes failed", (error as Error).name);
  }
  return { outcome, usage };
}
