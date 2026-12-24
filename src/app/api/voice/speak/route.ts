import { z } from "zod";
import { voice } from "@/providers/voice";
import { withinLimit } from "@/server/rate-limit";
import { fromOurSite } from "@/server/same-site";
import { recordVoice, withinDailySpend } from "@/server/spend";
import { asUser } from "@/server/supabase";

export const maxDuration = 45;
const input = z.object({ text: z.string().trim().min(1).max(600) });

/** Reads one sentence of Sana's aloud. Only for people in a conversation, with limits, because each one costs money. */
export async function POST(request: Request) {
  const provider = voice();
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!fromOurSite(request) || !provider || !parsed.success) return new Response(null, { status: 400 });
  const { data: { user } } = await (await asUser()).auth.getUser();
  if (!user) return new Response(null, { status: 403 });
  if (!(await withinLimit("say:user", user.id)) || !(await withinDailySpend())) return new Response(null, { status: 429 });
  const started = Date.now();
  try {
    const { audio, type, ...cost } = await provider.say(parsed.data.text);
    await recordVoice("say", provider.name, cost, started);
    return new Response(audio, { headers: { "Content-Type": type, "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("speaking failed", (error as Error).message);
    return new Response(null, { status: 502 });
  }
}
