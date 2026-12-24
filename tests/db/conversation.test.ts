import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { pool, world, type World } from "./helpers";

afterAll(() => pool.end());
const server = { role: "service_role" as const };
type Me = { role: "authenticated"; user: string };

const send = (w: World, me: Me, id: string, body = "hello") => w.as(me, "select public.send_message($1, $2)", [id, body]);
const claim = async (w: World, me: Me, id: string) => (await w.as<{ claim_turn: string | null }>(me, "select public.claim_turn($1)", [id]))[0].claim_turn;
const reply = async (w: World, id: string, by: string | null, body = "hi") =>
  (await w.as<{ save_reply: boolean }>(server, "select public.save_reply($1, $2, $3)", [id, by, body]))[0].save_reply;
const draft = async (w: World, me: Me) => (await w.as<{ current_draft: string }>(me, "select public.current_draft()"))[0].current_draft;
const addFact = (w: World, me: Me, profile: string, body = "Built payments") => w.as(me,
  "insert into public.profile_items (profile_id, kind, body, quote, source) values ($1, 'experience', $2, 'payments banaya', 'conversation')", [profile, body]);

describe("who can read or write a conversation", () => {
  it("hides everything about it from other candidates, employers and signed-out visitors", () => world(async (w) => {
    const a = await w.talker();
    const id = randomUUID();
    await send(w, a.me, id);
    const profile = await draft(w, a.me);
    await addFact(w, a.me, profile);
    await w.as(a.me, "insert into public.cv_texts (candidate_id, body) values ($1, 'cv')", [a.id]);
    await w.as(a.me, "insert into public.handoffs (candidate_id, reason) values ($1, 'help')", [a.id]);
    const b = await w.talker();
    const employer = await w.employer("Acme");
    for (const [table, columns] of [["conversations", "id"], ["messages", "id"], ["cv_texts", "body"], ["handoffs", "id"], ["profile_items", "id"], ["profile_preferences", "profile_id"]]) {
      const own = await w.as(a.me, `select ${columns} from public.${table}`);
      expect(own.length, table).toBe(1);
      const mine = Object.values(own[0])[0];
      for (const other of [b.me, employer.me]) {
        expect((await w.as(other, `select ${columns} from public.${table}`)).map((row) => Object.values(row)[0]), table).not.toContain(mine);
      }
      await expect(w.as({ role: "anon" }, `select ${columns} from public.${table}`), table).rejects.toThrow(/permission denied/);
    }
  }));

  it("stops other people changing or adding to someone's notes", () => world(async (w) => {
    const a = await w.talker();
    const b = await w.talker();
    const profile = await draft(w, a.me);
    await addFact(w, a.me, profile);
    await expect(addFact(w, b.me, profile, "Lies")).rejects.toThrow(/row-level security/);
    expect(await w.as(b.me, "update public.profile_items set body = 'x' returning id")).toEqual([]);
    expect(await w.as(b.me, "delete from public.profile_items returning id")).toEqual([]);
    expect(await w.as(b.me, "update public.profile_preferences set notice_days = 1 where profile_id = $1 returning profile_id", [profile])).toEqual([]);
    for (const table of ["cv_texts (candidate_id, body)", "handoffs (candidate_id, reason)", "candidate_private_notes (candidate_id, body)"]) {
      await expect(w.as(b.me, `insert into public.${table} values ($1, 'x')`, [a.id]), table).rejects.toThrow(/row-level security/);
    }
  }));

  it("keeps Dubai preferences in new drafts, and refuses other currencies and visa details", () => world(async (w) => {
    const a = await w.talker();
    const profile = await draft(w, a.me);
    const set = (change: string) => w.as(a.me, `update public.profile_preferences set ${change} where profile_id = $1 returning profile_id`, [profile]);
    expect(await set("in_uae = true, visa = 'needs_sponsor', salary_min_minor = 2500000, salary_currency = 'AED', salary_period = 'month', salary_basis = 'total'")).toHaveLength(1);
    await expect(set("salary_currency = 'PKR'")).rejects.toThrow(/check constraint/);
    await expect(set("visa = 'spouse'")).rejects.toThrow(/check constraint/);
    await expect(set("salary_basis = 'net'")).rejects.toThrow(/check constraint/);
  }));

  it("lets nobody but the server write as the agent or see costs", () => world(async (w) => {
    const a = await w.talker();
    const id = randomUUID();
    await send(w, a.me, id);
    await expect(w.as(a.me, "insert into public.messages (id, conversation_id, author, body, reply_to) values ($1, $2, 'agent', 'x', $3)", [randomUUID(), a.conversation, id])).rejects.toThrow(/permission denied/);
    await expect(w.as(a.me, "select claim from public.messages")).rejects.toThrow(/permission denied/);
    for (const call of [`save_reply('${id}', '${id}', 'x')`, `release_turn('${id}', '${id}')`, "ai_spend_today()", `adopt_conversation('${id}', '${id}')`]) {
      await expect(w.as(a.me, `select public.${call}`), call).rejects.toThrow(/permission denied/);
    }
    await expect(w.as(a.me, "select * from private.ai_calls")).rejects.toThrow(/permission denied/);
  }));

  it("does not let employers start a conversation", () => world(async (w) => {
    const employer = await w.employer("Acme");
    await expect(w.as(employer.me, "select public.start_conversation('x')")).rejects.toThrow(/employer/);
  }));
});

describe("sending and answering", () => {
  it("saves a repeated message once and answers it once", () => world(async (w) => {
    const a = await w.talker();
    const id = randomUUID();
    await send(w, a.me, id);
    await send(w, a.me, id);
    const first = await claim(w, a.me, id);
    expect(first).toBeTruthy();
    expect(await claim(w, a.me, id)).toBeNull();
    expect(await reply(w, id, randomUUID())).toBe(false);
    expect(await reply(w, id, first)).toBe(true);
    expect(await reply(w, id, first, "again")).toBe(false);
    expect(await claim(w, a.me, id)).toBeNull();
    expect((await w.as(a.me, "select body from public.messages order by position")).map((m) => m.body)).toEqual(["hello", "hi"]);
  }));

  it("lets a message be answered after a server dies or gives up", () => world(async (w) => {
    const a = await w.talker();
    const id = randomUUID();
    await send(w, a.me, id);
    const dead = await claim(w, a.me, id);
    await w.sql("update public.messages set claimed_at = now() - interval '3 minutes' where id = $1", [id]);
    const second = await claim(w, a.me, id);
    expect(second).toBeTruthy();
    expect(await reply(w, id, dead)).toBe(false);
    await w.as(server, "select public.release_turn($1, $2)", [id, second]);
    expect(await claim(w, a.me, id)).toBeTruthy();
  }));

  it("refuses a second message before the first is answered, reused ids, and other people's messages", () => world(async (w) => {
    const a = await w.talker();
    const b = await w.talker();
    const id = randomUUID();
    await send(w, a.me, id);
    await expect(send(w, a.me, randomUUID())).rejects.toThrow(/still answering/);
    await expect(send(w, a.me, id, "different")).rejects.toThrow(/already used/);
    await expect(send(w, b.me, id)).rejects.toThrow(/already used/);
    expect(await claim(w, b.me, id)).toBeNull();
  }));

  it("stores nothing after consent is withdrawn", () => world(async (w) => {
    const a = await w.talker();
    await w.as(a.me, "select public.withdraw_consent('store_conversation')");
    await expect(send(w, a.me, randomUUID())).rejects.toThrow(/no consent/);
  }));
});

describe("profile", () => {
  it("needs a quote for every line the person did not write", () => world(async (w) => {
    const a = await w.talker();
    const profile = await draft(w, a.me);
    await expect(w.as(a.me, "insert into public.profile_items (profile_id, kind, body, quote, source) values ($1, 'skill', 'AWS', null, 'conversation')", [profile])).rejects.toThrow(/check constraint/);
  }));

  it("is approved only by its owner, with an email and something in it, and then cannot change", () => world(async (w) => {
    const a = await w.talker(true);
    const b = await w.talker();
    const profile = await draft(w, a.me);
    const approve = (me: Me) => w.as(me, "select public.approve_profile($1, 'Ayesha')", [profile]);
    await expect(approve(b.me)).rejects.toThrow(/no draft/);
    await expect(approve(a.me)).rejects.toThrow(/email needed/);
    await w.sql("update auth.users set email = 'new@example.test', is_anonymous = false where id = $1", [a.me.user]);
    expect(await w.sql("select email from public.candidate_identity where candidate_id = $1", [a.id])).toEqual([{ email: "new@example.test" }]);
    await expect(approve(a.me)).rejects.toThrow(/empty/);
    await addFact(w, a.me, profile);
    await w.as(a.me, "insert into public.cv_texts (candidate_id, body) values ($1, 'cv')", [a.id]);
    await approve(a.me);
    expect(await w.as(a.me, "select status from public.candidates")).toEqual([{ status: "active" }]);
    expect(await w.as(a.me, "select 1 from public.cv_texts")).toEqual([]);
    await expect(addFact(w, a.me, profile, "Later")).rejects.toThrow(/row-level security/);
    expect(await w.as(a.me, "update public.profile_items set body = 'x' returning id")).toEqual([]);
    await expect(w.as(a.me, "update public.candidate_profiles set status = 'approved'")).rejects.toThrow(/permission denied/);

    const next = await draft(w, a.me);
    expect(next).not.toBe(profile);
    expect(await draft(w, a.me)).toBe(next);
    expect((await w.as(a.me, "select body from public.profile_items where profile_id = $1", [next])).map((i) => i.body)).toEqual(["Built payments"]);
  }));
});

describe("saving with an email that already has an account", () => {
  it("moves the conversation to an account that has none", () => world(async (w) => {
    const visitor = await w.talker(true);
    await send(w, visitor.me, randomUUID());
    const owner = await w.user();
    const me = { role: "authenticated" as const, user: owner };
    await w.as(me, "select public.choose_side('candidate')");
    const adopt = async () => (await w.as(server, "select public.adopt_conversation($1, $2) as ok", [visitor.me.user, owner]))[0].ok;
    expect(await adopt()).toBe(true);
    expect((await w.as(me, "select body from public.messages")).length).toBe(1);
    expect(await w.as(me, "select email from public.candidate_identity")).toEqual([{ email: `${owner}@example.test` }]);
    expect(await w.sql("select 1 from auth.users where id = $1", [visitor.me.user])).toEqual([]);
    await send(w, me, randomUUID()).catch((error) => expect(error.message).toMatch(/still answering/));
    expect(await adopt()).toBe(false);
  }));

  it("never overwrites a conversation, joins an employer, or takes over a saved account", () => world(async (w) => {
    const visitor = await w.talker(true);
    const existing = await w.talker();
    const employer = await w.employer("Acme");
    const empty = { me: { user: await w.user() } };
    for (const [from, to] of [[visitor, existing], [visitor, employer], [existing, visitor], [existing, empty]]) {
      expect(await w.as(server, "select public.adopt_conversation($1, $2) as ok", [from.me.user, to.me.user])).toEqual([{ ok: false }]);
    }
  }));
});

describe("housekeeping", () => {
  it("deletes only abandoned unsaved conversations and old CV text", () => world(async (w) => {
    const old = await w.talker(true);
    const active = await w.talker(true);
    const saved = await w.talker();
    await w.sql("update auth.users set created_at = now() - interval '40 days'");
    await send(w, active.me, randomUUID());
    for (const [who, age] of [[active, "8 days"], [saved, "6 days"]] as const) {
      await w.sql("insert into public.cv_texts (candidate_id, body, created_at) values ($1, 'cv', now() - $2::interval)", [who.id, age]);
    }
    await w.sql("select private.clean_up()");
    const left = (await w.sql<{ id: string }>("select id from public.candidates")).map((c) => c.id);
    expect(left).not.toContain(old.id);
    expect(left).toEqual(expect.arrayContaining([active.id, saved.id]));
    expect(await w.sql("select candidate_id from public.cv_texts where candidate_id = any($1)", [[active.id, saved.id]])).toEqual([{ candidate_id: saved.id }]);
  }));

  it("removes everything when someone deletes their account", () => world(async (w) => {
    const a = await w.talker();
    const id = randomUUID();
    await send(w, a.me, id);
    await addFact(w, a.me, await draft(w, a.me));
    await w.as(server, "select public.record_ai_call($1, 'conversation', 'fake', 'fake', 'v', 'ok', 1, 0, 1, 5, 9)", [id]);
    await w.sql("delete from auth.users where id = $1", [a.me.user]);
    for (const table of ["conversations", "candidate_profiles"]) expect(await w.sql(`select 1 from public.${table} where candidate_id = $1`, [a.id])).toEqual([]);
    expect(await w.sql("select 1 from public.messages where id = $1", [id])).toEqual([]);
    expect(await w.sql("select conversation_id from private.ai_calls order by id desc limit 1")).toEqual([{ conversation_id: null }]);
  }));

  it("shows requests for a person only to a verified admin, and logs it", () => world(async (w) => {
    const a = await w.talker();
    await w.as(a.me, "insert into public.handoffs (candidate_id, reason) values ($1, 'help')", [a.id]);
    const admin = await w.admin();
    for (const who of [a.me, { ...admin, aal: "aal1" as const }]) {
      await expect(w.as(who, "select * from public.admin_handoffs()")).rejects.toThrow(/not allowed/);
      await expect(w.as(who, "select public.admin_resolve_handoff($1)", [randomUUID()])).rejects.toThrow(/not allowed/);
    }
    const [request] = (await w.as(admin, "select * from public.admin_handoffs()")).filter((r) => r.reason === "help");
    expect((await w.as(a.me, "select action from public.my_access_log()")).map((l) => l.action)).toContain("admin_read_help_request");
    await w.as(admin, "select public.admin_resolve_handoff($1)", [request.id]);
    expect((await w.as(admin, "select id from public.admin_handoffs()")).map((r) => r.id)).not.toContain(request.id);
  }));
});
