import { check } from "@/data/candidate/notebook";
import { asUser } from "@/server/supabase";

/** Everything we hold about the person, read with their own permissions. */
export async function GET() {
  const db = await asUser();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return new Response(null, { status: 404 });
  const tables = {
    account: db.from("accounts").select("side, created_at"),
    candidate: db.from("candidates").select("status, created_at"),
    contact_details: db.from("candidate_identity").select("full_name, email, phone, updated_at"),
    consents: db.from("consents").select("purpose, wording_version, given_at, withdrawn_at"),
    conversation: db.from("messages").select("author, body, created_at").order("position"),
    cv_text: db.from("cv_texts").select("body, created_at"),
    private_notes: db.from("candidate_private_notes").select("body, created_at"),
    blocked_companies: db.from("company_blocks").select("company_name, created_at"),
    profiles: db.from("candidate_profiles").select("version, status, headline, summary, approved_at, created_at, profile_items(kind, body, quote, source), profile_preferences(*)").order("version"),
    requests_for_a_person: db.from("handoffs").select("reason, created_at, resolved_at"),
    times_our_team_or_an_employer_saw_your_data: db.rpc("my_access_log"),
  };
  const entries = await Promise.all(Object.entries(tables).map(async ([name, query]) => {
    const { data, error } = await query;
    check(error, `Export ${name}`);
    return [name, data] as const;
  }));
  return new Response(JSON.stringify({ exported_at: new Date().toISOString(), signed_in_as: user.email || null, ...Object.fromEntries(entries) }, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="my-data.json"', "Cache-Control": "private, no-store" },
  });
}
