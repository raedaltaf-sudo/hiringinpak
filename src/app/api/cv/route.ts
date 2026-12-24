import { check, candidateId } from "@/data/candidate/notebook";
import { ai } from "@/providers/ai";
import { readUpTo } from "@/server/body";
import { asText, MAX_CV_BYTES, readCv } from "@/server/cv";
import { withinLimit } from "@/server/rate-limit";
import { fromOurSite } from "@/server/same-site";
import { recordAiCall, withinDailySpend } from "@/server/spend";
import { asUser } from "@/server/supabase";

export const maxDuration = 90;
const fail = (status: number, code: "invalid" | "size" | "unreadable" | "limit" | "full") => Response.json({ code }, { status });

/** Reads a CV and keeps only its text, without personal details. The body is the file itself. */
export async function POST(request: Request) {
  if (!fromOurSite(request)) return fail(403, "invalid");
  const db = await asUser();
  const { data: { user } } = await db.auth.getUser();
  const candidate = user && (await candidateId(db));
  if (!user || !candidate) return fail(403, "invalid");
  if (!(await withinLimit("cv:user", user.id))) return fail(429, "limit");

  const bytes = await readUpTo(request, MAX_CV_BYTES);
  if (!bytes) return fail(413, "size");
  let read = await readCv(bytes);
  if (read.kind === "image") {
    if (!(await withinDailySpend())) return fail(503, "full");
    const started = Date.now();
    const provider = ai();
    const { text, outcome, usage } = await provider.readImage(read.jpeg);
    await recordAiCall({ message: null, purpose: "read_cv_photo", provider: provider.name, promptVersion: "cv-1", outcome, usage, started });
    // The same clean-up runs on what the model read.
    read = outcome === "refused" ? { kind: "unreadable" } : asText(text);
  }
  if (read.kind !== "text") return fail(422, "unreadable");
  const { error } = await db.from("cv_texts").upsert({ candidate_id: candidate, body: read.text });
  check(error, "Save CV text");
  return Response.json({ ok: true });
}
