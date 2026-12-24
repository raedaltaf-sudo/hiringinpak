import { removeIds } from "@/domain/redaction";
import { voice } from "@/providers/voice";
import { beginConversation } from "@/server/begin";
import { readUpTo } from "@/server/body";
import { loadConversation } from "@/data/candidate/conversation";
import { withinLimit } from "@/server/rate-limit";
import { fromOurSite } from "@/server/same-site";
import { recordVoice, withinDailySpend } from "@/server/spend";
import { asUser } from "@/server/supabase";

export const maxDuration = 45;
const types = ["audio/webm", "audio/mp4", "audio/ogg", "audio/wav"];
const fail = (status: number, code: "invalid" | "agree" | "limit" | "employer" | "full" | "failed") => Response.json({ code }, { status });

/** Turns what someone just said on a call into words. The recording is passed on and never stored by us. */
export async function POST(request: Request) {
  if (!fromOurSite(request)) return fail(403, "invalid");
  const provider = voice();
  const type = request.headers.get("content-type")?.split(";")[0] ?? "";
  if (!provider || !types.includes(type)) return fail(400, "invalid");

  const db = await asUser();
  let user = (await db.auth.getUser()).data.user;
  // A voice goes to another company, so agreement comes first here too.
  if (!user || !(await loadConversation(db))) {
    const begun = await beginConversation(db, user, request.headers.get("x-agree")?.slice(0, 40) || undefined);
    if (typeof begun === "string") return fail(begun === "limit" ? 429 : 403, begun);
    user = begun;
  }
  if (!(await withinLimit("hear:user", user.id))) return fail(429, "limit");
  if (!(await withinDailySpend())) return fail(503, "full");
  const audio = await readUpTo(request, 4 * 1024 * 1024);
  if (!audio) return fail(413, "invalid");
  const started = Date.now();
  try {
    const { text, ...cost } = await provider.hear(audio, type);
    await recordVoice("hear", provider.name, cost, started);
    return Response.json({ text: removeIds(text).slice(0, 4000) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("hearing failed", (error as Error).message);
    return fail(502, "failed");
  }
}
