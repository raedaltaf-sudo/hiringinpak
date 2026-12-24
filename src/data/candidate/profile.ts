import "server-only";
import type { Fact, Preferences } from "@/agents/sana/tools";
import { check, type Client } from "./notebook";

export type Item = Fact & { id: string };
export type Profile = {
  id: string; version: number; status: "draft" | "approved"; headline: string | null; summary: string | null;
  items: Item[]; preferences: Preferences;
};

/** The newest version, whether or not it is approved. */
export async function loadProfile(db: Client): Promise<Profile | null> {
  const { data, error } = await db.from("candidate_profiles")
    .select("id, version, status, headline, summary, profile_items(id, position, kind, body, quote, source), profile_preferences(*)")
    .order("version", { ascending: false }).limit(1).order("position", { referencedTable: "profile_items" }).maybeSingle();
  check(error, "Load profile");
  if (!data) return null;
  const { profile_items, profile_preferences, ...profile } = data;
  return { ...profile, items: profile_items, preferences: profile_preferences } as unknown as Profile;
}

/** What Sana is reminded of on each turn. */
export async function notesFor(db: Client) {
  const [profile, blocks, notes] = await Promise.all([
    loadProfile(db), db.from("company_blocks").select("company_name"), db.from("candidate_private_notes").select("body"),
  ]);
  check(blocks.error, "Load blocks");
  check(notes.error, "Load notes");
  const p = profile?.preferences;
  return JSON.stringify({
    facts: profile?.items.map(({ kind, body }) => ({ kind, statement: body })) ?? [],
    preferences: p && {
      salary: p.salary_min_minor && { min: p.salary_min_minor / 100, max: p.salary_max_minor! / 100, currency: p.salary_currency, period: p.salary_period, basis: p.salary_basis },
      notice_days: p.notice_days, arrangements: p.arrangements, areas: p.areas, shifts: p.shifts, other: p.other, visa: p.visa, in_uae: p.in_uae,
    },
    blocked_companies: blocks.data!.map((b) => b.company_name),
    private_notes: notes.data!.map((n) => n.body),
    profile_status: profile?.status ?? "empty",
  });
}
