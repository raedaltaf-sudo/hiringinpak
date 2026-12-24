"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { arrangements, bases, currencies, kinds, shifts, visas } from "@/agents/sana/tools";
import { candidateId, check, draftId } from "@/data/candidate/notebook";
import { hasPersonalDetail } from "@/domain/redaction";
import { parseAmounts } from "@/domain/salary";
import { requireUser } from "@/server/session";
import { asUser } from "@/server/supabase";

export type Result = { error?: "badSalary" | "badNotice" | "badText" | "approveFailed"; saved?: boolean };

async function database() {
  await requireUser();
  return asUser();
}
const id = (form: FormData) => z.uuid().parse(form.get("id"));
const done = (): Result => { revalidatePath("/profile"); return { saved: true }; };
const line = (max: number) => z.string().trim().min(1).max(max).refine((text) => !hasPersonalDetail(text));
const optional = (max: number) => z.string().trim().max(max).refine((text) => !hasPersonalDetail(text)).transform((text) => text || null);

export async function startChanges() {
  await draftId(await database());
  revalidatePath("/profile");
}

export async function saveAbout(_: Result, form: FormData): Promise<Result> {
  const parsed = z.object({ headline: optional(160), summary: optional(1200) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "badText" };
  const db = await database();
  check((await db.from("candidate_profiles").update(parsed.data).eq("id", await draftId(db))).error, "Save summary");
  return done();
}

/** Once the person rewrites a line, it is their statement and no longer needs a quote. */
export async function saveItem(_: Result, form: FormData): Promise<Result> {
  const db = await database();
  if (form.get("intent") === "remove") {
    check((await db.from("profile_items").delete().eq("id", id(form))).error, "Remove line");
    return done();
  }
  const body = line(400).safeParse(form.get("body"));
  if (!body.success) return { error: "badText" };
  const { error } = await db.from("profile_items").update({ body: body.data, quote: null, source: "candidate" }).eq("id", id(form));
  check(error, "Change line", "23505");
  return done();
}

export async function addItem(_: Result, form: FormData): Promise<Result> {
  const parsed = z.object({ kind: z.enum(kinds), body: line(400) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "badText" };
  const db = await database();
  check((await db.from("profile_items").insert({ profile_id: await draftId(db), ...parsed.data, source: "candidate" })).error, "Add line", "23505");
  return done();
}

export async function savePreferences(_: Result, form: FormData): Promise<Result> {
  const read = (name: string) => String(form.get(name) ?? "").trim();
  const [min, max] = ["salary_min", "salary_max"].map((name) => (read(name) ? parseAmounts(read(name)) : []));
  const lowest = min[0];
  const highest = max[0] ?? lowest;
  if ((read("salary_min") && min.length !== 1) || (read("salary_max") && (max.length !== 1 || !lowest)) || lowest === 0 || highest < lowest || highest > 1e9) return { error: "badSalary" };
  const notice = z.coerce.number().int().min(0).max(365).safeParse(read("notice_days") || 0);
  if (!notice.success) return { error: "badNotice" };
  const rest = z.object({
    arrangements: z.array(z.enum(arrangements)), shifts: z.array(z.enum(shifts)), areas: z.array(line(60)).max(20), other: optional(600),
    visa: z.enum(visas).nullable(), in_uae: z.boolean().nullable(),
  }).safeParse({
    arrangements: form.getAll("arrangements"), shifts: form.getAll("shifts"), other: read("other"),
    visa: read("visa") || null, in_uae: read("in_uae") ? read("in_uae") === "yes" : null,
    areas: read("areas").split(/[,،\n]/).map((area) => area.trim()).filter(Boolean),
  });
  if (!rest.success) return { error: "badText" };
  const money = lowest ? z.object({
    salary_currency: z.enum(currencies), salary_period: z.enum(["month", "year", "hour"]), salary_basis: z.enum(bases),
  }).parse(Object.fromEntries(form)) : { salary_currency: null, salary_period: null, salary_basis: null };
  const db = await database();
  const { error } = await db.from("profile_preferences").update({
    ...rest.data, ...money, notice_days: read("notice_days") ? notice.data : null,
    salary_min_minor: lowest ? lowest * 100 : null, salary_max_minor: lowest ? highest * 100 : null, salary_quote: null,
  }).eq("profile_id", await draftId(db));
  check(error, "Save preferences");
  return done();
}

export async function changeBlocks(_: Result, form: FormData): Promise<Result> {
  const db = await database();
  if (form.get("intent") === "remove") {
    check((await db.from("company_blocks").delete().eq("id", id(form))).error, "Unblock");
    return done();
  }
  const name = z.string().trim().min(1).max(160).safeParse(form.get("company"));
  if (!name.success) return { error: "badText" };
  check((await db.from("company_blocks").insert({ candidate_id: await candidateId(db), company_name: name.data })).error, "Block", "23505");
  return done();
}

export async function removeNote(form: FormData) {
  check((await (await database()).from("candidate_private_notes").delete().eq("id", id(form))).error, "Remove note");
  revalidatePath("/profile");
}

export async function approve(_: Result, form: FormData): Promise<Result> {
  const name = z.string().trim().min(1).max(120).safeParse(form.get("name"));
  if (!name.success) return { error: "approveFailed" };
  // The id shown on the page, so a version the person has not seen cannot be approved.
  const { error } = await (await database()).rpc("approve_profile", { p_profile: id(form), p_name: name.data });
  return error ? { error: "approveFailed" } : done();
}
