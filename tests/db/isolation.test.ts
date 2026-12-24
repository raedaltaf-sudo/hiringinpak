import { afterAll, describe, expect, it } from "vitest";
import { pool, world } from "./helpers";

afterAll(() => pool.end());

const candidateTables = [
  "accounts", "candidates", "candidate_identity", "candidate_profiles",
  "candidate_private_notes", "consents", "company_blocks",
];

describe("the database as a whole", () => {
  it("has row-level security on every table", () => world(async (w) => {
    const open = await w.sql(`select n.nspname, c.relname from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'private') and c.relkind in ('r', 'p') and not c.relrowsecurity`);
    expect(open).toEqual([]);
  }));

  it("gives signed-out visitors nothing", () => world(async (w) => {
    const tables = await w.sql(`select table_schema, table_name, privilege_type
      from information_schema.role_table_grants
      where grantee in ('anon', 'PUBLIC') and table_schema in ('public', 'private')`);
    const functions = await w.sql(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')`);
    expect({ tables, functions }).toEqual({ tables: [], functions: [] });
  }));

  it("keeps new tables and functions closed until something is granted", () => world(async (w) => {
    await w.sql("create table public.added_later (id int)");
    await w.sql("create function public.added_later_fn() returns int language sql as 'select 1'");
    for (const role of ["anon", "authenticated", "service_role"] as const) {
      await expect(w.as({ role }, "select * from public.added_later")).rejects.toThrow(/permission denied/);
      await expect(w.as({ role }, "select public.added_later_fn()")).rejects.toThrow(/permission denied/);
    }
  }));

  it("never lets a signed-in user read private tables", () => world(async (w) => {
    const admin = await w.admin();
    const tables = await w.sql<{ relname: string }>(`select c.relname from pg_class c
      join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'private' and c.relkind = 'r'`);
    expect(tables.length).toBeGreaterThan(5);
    for (const { relname } of tables) {
      await expect(w.as(admin, `select * from private.${relname}`)).rejects.toThrow(/permission denied/);
    }
  }));

  it("pins the search path of every privileged function", () => world(async (w) => {
    const loose = await w.sql(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private') and p.prosecdef
        and not coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=""%'`);
    expect(loose).toEqual([]);
  }));
});

describe("candidates", () => {
  it("see their own rows and nobody else's", () => world(async (w) => {
    const sana = await w.candidate("Ayesha");
    await w.candidate("Hamza");
    await w.as(sana.me, "insert into public.company_blocks (candidate_id, company_name) values ($1, 'X')", [sana.id]);
    for (const table of candidateTables) {
      const [{ count }] = await w.as<{ count: string }>(sana.me, `select count(*) from public.${table}`);
      expect([table, count]).toEqual([table, "1"]);
    }
  }));

  it("cannot change or delete another candidate's rows", () => world(async (w) => {
    const a = await w.candidate("Ayesha");
    const b = await w.candidate("Hamza");
    await w.as(a.me, "update public.candidate_identity set full_name = 'Changed' where candidate_id = $1", [b.id]);
    await w.as(a.me, "delete from public.candidate_private_notes where candidate_id = $1", [b.id]);
    await expect(w.as(a.me, "insert into public.company_blocks (candidate_id, company_name) values ($1, 'X')", [b.id]))
      .rejects.toThrow(/row-level security/);
    const [row] = await w.sql(`select full_name, (select count(*) from public.candidate_private_notes where candidate_id = $1)
      as notes from public.candidate_identity where candidate_id = $1`, [b.id]);
    expect(row).toEqual({ full_name: "Hamza", notes: "1" });
  }));

  it("cannot approve themselves, switch side or edit their sign-in email", () => world(async (w) => {
    const a = await w.candidate("Ayesha");
    for (const statement of [
      "update public.candidates set status = 'active'",
      "update public.candidate_profiles set status = 'approved'",
      "update public.accounts set side = 'employer'",
      "update public.candidate_identity set email = 'x@example.test'",
      "insert into public.consents (user_id, purpose, wording_version) values (gen_random_uuid(), 'matching', 'x')",
    ]) {
      await expect(w.as(a.me, statement), statement).rejects.toThrow(/permission denied/);
    }
    const [{ choose_side }] = await w.as<{ choose_side: string }>(a.me, "select public.choose_side('employer')");
    expect(choose_side).toBe("candidate");
  }));
});

describe("employers", () => {
  it("see their own company and roles only", () => world(async (w) => {
    const a = await w.employer("Acme");
    await w.employer("Other");
    expect(await w.as(a.me, "select id from public.companies")).toEqual([{ id: a.id }]);
    expect(await w.as(a.me, "select id from public.roles")).toEqual([{ id: a.role }]);
    expect(await w.as(a.me, "select user_id from public.company_members")).toEqual([{ user_id: a.me.user }]);
  }));

  it("see no candidate table at all, even after an introduction", () => world(async (w) => {
    const { employer } = await introduced(w);
    for (const table of candidateTables.filter((t) => t !== "accounts")) {
      expect([table, await w.as(employer.me, `select * from public.${table}`)]).toEqual([table, []]);
    }
  }));

  it("cannot verify their company, publish a role or join another company", () => world(async (w) => {
    const a = await w.employer("Acme", "unverified");
    const b = await w.employer("Other");
    await expect(w.as(a.me, "update public.companies set status = 'verified'")).rejects.toThrow(/permission denied/);
    await expect(w.as(a.me, "update public.roles set status = 'live'")).rejects.toThrow(/permission denied/);
    await expect(w.as(a.me, "insert into public.company_members values ($1, $2)", [b.id, a.me.user])).rejects.toThrow(/permission denied/);
  }));
});

type W = Parameters<Parameters<typeof world>[0]>[0];

async function setup(w: W) {
  const candidate = await w.candidate("Ayesha");
  const employer = await w.employer("Acme");
  const admin = await w.admin();
  const match = await w.match(candidate.id, employer.role);
  return { candidate, employer, admin, match };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const review = (w: W, s: Setup, approve = true) =>
  w.as(s.admin, "select public.review_match($1, $2, $3, 'Evidence checked by hand')", [s.match.id, s.match.card, approve]);
const accept = (w: W, s: Setup, card = s.match.card) =>
  w.as(s.candidate.me, "select public.answer_offer($1, $2, true)", [s.match.id, card]);
const employerAccepts = (w: W, s: Setup) =>
  w.as(s.employer.me, "select public.answer_card($1, true)", [s.match.id]);
const contact = (w: W, s: Setup) =>
  w.as(s.employer.me, "select * from public.introduced_contact($1)", [s.match.id]);

async function introduced(w: W) {
  const s = await setup(w);
  await review(w, s);
  await accept(w, s);
  await employerAccepts(w, s);
  return s;
}

describe("identity and mutual consent", () => {
  it("hides the candidate until each step is done, then releases contact details and logs it", () => world(async (w) => {
    const s = await setup(w);
    const shortlist = () => w.as(s.employer.me, "select * from public.role_shortlist($1)", [s.employer.role]);

    expect(await w.as(s.candidate.me, "select * from public.my_offers()")).toEqual([]);
    await expect(employerAccepts(w, s)).rejects.toThrow(/match not found/);

    await review(w, s);
    expect(await w.as(s.candidate.me, "select * from public.my_offers()")).toHaveLength(1);
    expect(await shortlist()).toEqual([]);
    await expect(contact(w, s)).rejects.toThrow(/match not found/);

    await accept(w, s);
    const cards = await shortlist();
    expect(cards).toEqual([{ match_id: s.match.id, state: "presented", card: { summary: "Backend engineer" } }]);
    expect(JSON.stringify(cards)).not.toContain(s.candidate.id);
    await expect(contact(w, s)).rejects.toThrow(/match not found/);

    await employerAccepts(w, s);
    expect(await contact(w, s)).toEqual([{ full_name: "Ayesha", email: s.candidate.email, phone: "03001234567" }]);
    expect(await w.sql("select action, actor from private.access_log where candidate_id = $1", [s.candidate.id]))
      .toEqual([{ action: "introduced_contact", actor: s.employer.me.user }]);
  }));

  it("does not let another employer or candidate act on the match", () => world(async (w) => {
    const s = await introduced(w);
    const other = await w.employer("Other");
    const stranger = await w.candidate("Hamza");
    expect(await w.as(other.me, "select * from public.role_shortlist($1)", [s.employer.role])).toEqual([]);
    await expect(w.as(other.me, "select * from public.introduced_contact($1)", [s.match.id])).rejects.toThrow(/not found/);
    await expect(w.as(stranger.me, "select public.withdraw_from_match($1)", [s.match.id])).rejects.toThrow(/not found/);
    expect(await w.as(stranger.me, "select * from public.my_offers()")).toEqual([]);
  }));

  it("needs a review by an admin with two-factor sign-in", () => world(async (w) => {
    const s = await setup(w);
    await expect(accept(w, s)).rejects.toThrow(/cannot move match/);
    await expect(review(w, { ...s, admin: { ...s.admin, aal: "aal1" as "aal2" } })).rejects.toThrow(/not allowed/);
    await expect(review(w, { ...s, admin: { ...s.employer.me, aal: "aal2" } })).rejects.toThrow(/not allowed/);
    await expect(w.as(s.admin, "select public.review_match($1, $2, true, 'ok')", [s.match.id, s.match.card])).rejects.toThrow();
    expect(await w.state(s.match.id)).toBe("proposed");
  }));

  it("never tells the candidate about a match an admin rejected", () => world(async (w) => {
    const s = await setup(w);
    await review(w, s, false);
    expect(await w.as(s.candidate.me, "select * from public.my_offers()")).toEqual([]);
  }));

  it("rejects an accepted card that has since changed", () => world(async (w) => {
    const s = await setup(w);
    await review(w, s);
    await w.card(s.match.id);
    await expect(accept(w, s)).rejects.toThrow(/card has changed/);
  }));

  it("does not introduce on a card that was never reviewed", () => world(async (w) => {
    const s = await setup(w);
    await review(w, s);
    const newer = await w.card(s.match.id);
    await expect(accept(w, s, newer)).rejects.toThrow(/not been reviewed/);
  }));

  const breakers: [string, (w: W, s: Setup) => Promise<unknown>][] = [
    ["the candidate withdraws consent", (w, s) => w.as(s.candidate.me, "select public.withdraw_consent('matching')")],
    ["the candidate blocks the company under a slightly different name", (w, s) =>
      w.as(s.candidate.me, "insert into public.company_blocks (candidate_id, company_name) values ($1, 'ACME (Pvt.) Ltd')", [s.candidate.id])],
    ["the candidate withdraws", (w, s) => w.as(s.candidate.me, "select public.withdraw_from_match($1)", [s.match.id])],
    ["the candidate pauses", (w, s) => w.sql("update public.candidates set status = 'paused' where id = $1", [s.candidate.id])],
    ["the company loses verification", (w, s) => w.sql("update public.companies set status = 'suspended' where id = $1", [s.employer.id])],
    ["the role closes", (w, s) => w.sql("update public.roles set status = 'closed' where id = $1", [s.employer.role])],
  ];
  it.each(breakers)("stops an introduction if %s first", (_name, change) => world(async (w) => {
    const s = await setup(w);
    await review(w, s);
    await accept(w, s);
    await change(w, s);
    await expect(employerAccepts(w, s)).rejects.toThrow();
    await expect(contact(w, s)).rejects.toThrow(/match not found/);
  }));

  it("does not offer a role from a blocked company", () => world(async (w) => {
    const candidate = await w.candidate("Ayesha");
    const employer = await w.employer("Acme Technologies");
    await w.as(candidate.me, "insert into public.company_blocks (candidate_id, company_name) values ($1, 'acme technologies')", [candidate.id]);
    const s = { candidate, employer, admin: await w.admin(), match: await w.match(candidate.id, employer.role) };
    await expect(review(w, s)).rejects.toThrow(/not available/);
  }));
});

describe("admin and server functions", () => {
  it("shows the overview only after two-factor sign-in", () => world(async (w) => {
    const admin = await w.admin();
    expect(await w.as(admin, "select * from public.admin_overview()")).toHaveLength(1);
    await expect(w.as({ ...admin, aal: "aal1" }, "select * from public.admin_overview()")).rejects.toThrow(/not allowed/);
  }));

  it("limits attempts, and only the server can count them", () => world(async (w) => {
    const hit = () => w.as<{ ok: boolean }>({ role: "service_role" }, "select public.hit_rate_limit('k', 2, 3600) as ok");
    expect([(await hit())[0].ok, (await hit())[0].ok, (await hit())[0].ok]).toEqual([true, true, false]);
    const a = await w.candidate("Ayesha");
    await expect(w.as(a.me, "select public.hit_rate_limit('k', 2, 3600)")).rejects.toThrow(/permission denied/);
  }));

  it("removes everything about a candidate when their login is deleted", () => world(async (w) => {
    const s = await introduced(w);
    await contact(w, s);
    await w.sql("delete from auth.users where id = $1", [s.candidate.me.user]);
    for (const table of ["public.candidate_identity", "public.candidate_profiles", "public.candidate_private_notes", "private.matches", "private.access_log"]) {
      expect([table, await w.sql(`select 1 from ${table} where candidate_id = $1`, [s.candidate.id])]).toEqual([table, []]);
    }
  }));
});
