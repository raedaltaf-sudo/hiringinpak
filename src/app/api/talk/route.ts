import { after } from "next/server";
import { z } from "zod";
import { answer } from "@/agents/sana/turn";
import { loadConversation } from "@/data/candidate/conversation";
import { candidateId } from "@/data/candidate/notebook";
import { removeCnic } from "@/domain/redaction";
import { clientIp, withinLimit } from "@/server/rate-limit";
import { fromOurSite } from "@/server/same-site";
import { withinDailySpend } from "@/server/spend";
import { asUser } from "@/server/supabase";

export const maxDuration = 120;

const input = z.object({ id: z.uuid(), body: z.string().trim().min(1).max(4000), agree: z.string().max(40).optional() });
const fail = (status: number, code: "invalid" | "agree" | "limit" | "busy" | "taken" | "stale" | "full" | "employer") =>
  Response.json({ code }, { status });

/**
 * Sends one message to Sana and streams her answer, one JSON object per line.
 * Sending the same id again is always safe: it returns the saved answer, or
 * says "busy" while the first request is still working on it.
 */
export async function POST(request: Request) {
  if (!fromOurSite(request)) return fail(403, "invalid");
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid");
  const { id, agree } = parsed.data;
  const body = removeCnic(parsed.data.body);

  const db = await asUser();
  let user = (await db.auth.getUser()).data.user;
  let conversation = user && (await loadConversation(db));

  if (!conversation) {
    // Nothing is stored before the person agrees.
    if (!agree) return fail(403, "agree");
    if (!user) {
      if (!(await withinLimit("start:ip", await clientIp()))) return fail(429, "limit");
      const { data, error } = await db.auth.signInAnonymously();
      if (error || !data.user) throw new Error("Anonymous sign-in failed");
      user = data.user;
    }
    const { error } = await db.rpc("start_conversation", { p_wording: agree });
    if (error?.code === "42501") return fail(403, "employer");
    if (error) throw new Error(`Start conversation failed (${error.code})`);
  }
  // A resend of a saved message does not count towards the limit.
  if (!conversation?.messages.some((m) => m.id === id) && !(await withinLimit("message:user", user!.id))) return fail(429, "limit");

  const { error } = await db.rpc("send_message", { p_id: id, p_body: body });
  if (error?.code === "23505") return fail(409, "taken");
  if (error?.code === "55006") return fail(409, "stale");
  if (error) throw new Error(`Send message failed (${error.code})`);

  if (!(await withinDailySpend())) return fail(503, "full");
  const { data: claim, error: claimError } = await db.rpc("claim_turn", { p_message: id });
  if (claimError) throw new Error(`Claim failed (${claimError.code})`);

  if (!claim) {
    conversation = await loadConversation(db);
    const reply = conversation?.messages.find((m) => m.reply_to === id);
    return reply ? new Response(line({ done: reply.body, ready: Boolean(conversation?.ready_at) }), { headers }) : fail(409, "busy");
  }

  const candidate = (await candidateId(db))!;
  const encoder = new TextEncoder();
  let open = true;
  const stream = new ReadableStream({
    start(controller) {
      const send = (value: object) => {
        try { if (open) controller.enqueue(encoder.encode(line(value))); } catch { open = false; }
      };
      send({ saved: true });
      const work = answer(db, candidate, id, claim, (text) => send({ text }))
        .then(async (reply) => send({ done: reply, ready: Boolean((await loadConversation(db))?.ready_at) }))
        .catch((error: Error) => {
          console.error("reply failed", error.name, "status" in error ? error.status : error.message);
          send({ failed: true });
        })
        .finally(() => { if (open) controller.close(); });
      // Keeps going, and saves the answer, after the phone loses its connection.
      after(work);
    },
    cancel() { open = false; },
  });
  return new Response(stream, { headers });
}

const headers = { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "private, no-store", "X-Accel-Buffering": "no" };
const line = (value: object) => `${JSON.stringify(value)}\n`;
