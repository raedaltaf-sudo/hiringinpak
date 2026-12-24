import { randomUUID } from "node:crypto";
import pg from "pg";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
  throw new Error("Database tests only run against a local database.");
}
export const pool = new pg.Pool({ connectionString: url, max: 5 });

type Role = "anon" | "authenticated" | "service_role";

/** One transaction, rolled back at the end, in which the test can act as different people. */
export class World {
  constructor(readonly db: pg.PoolClient) {}

  async sql<T extends pg.QueryResultRow = Record<string, unknown>>(text: string, values: unknown[] = []) {
    return (await this.db.query<T>(text, values)).rows;
  }

  /** Runs one statement as someone would through the API. A failure does not end the transaction. */
  async as<T extends pg.QueryResultRow = Record<string, unknown>>(
    who: { role: Role; user?: string; aal?: "aal1" | "aal2" },
    text: string,
    values: unknown[] = [],
  ): Promise<T[]> {
    const claims = { role: who.role, sub: who.user, aal: who.aal ?? "aal1" };
    await this.db.query("savepoint act");
    try {
      await this.db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      await this.db.query(`set local role ${who.role}`);
      const { rows } = await this.db.query<T>(text, values);
      await this.db.query("reset role");
      await this.db.query("release savepoint act");
      return rows;
    } catch (error) {
      await this.db.query("rollback to savepoint act");
      throw error;
    } finally {
      await this.db.query("reset role");
      await this.db.query("select set_config('request.jwt.claims', '', true)");
    }
  }

  async user(anonymous = false) {
    const id = randomUUID();
    await this.sql("insert into auth.users (id, email, is_anonymous) values ($1, $2, $3)", [id, anonymous ? null : `${id}@example.test`, anonymous]);
    return id;
  }

  /** Someone who has just started talking. */
  async talker(anonymous = false) {
    const user = await this.user(anonymous);
    const me = { role: "authenticated" as const, user };
    const [{ start_conversation: conversation }] = await this.as<{ start_conversation: string }>(me, "select public.start_conversation('test-1')");
    const [{ id }] = await this.sql<{ id: string }>("select id from public.candidates where user_id = $1", [user]);
    return { id, me, conversation };
  }

  async candidate(name: string) {
    const user = await this.user();
    const me = { role: "authenticated" as const, user };
    await this.as(me, "select public.choose_side('candidate')");
    await this.as(me, "select public.give_consent('matching', 'test-1')");
    const [{ id }] = await this.sql<{ id: string }>(
      "update public.candidates set status = 'active' where user_id = $1 returning id", [user]);
    await this.sql("update public.candidate_identity set full_name = $2, phone = '03001234567' where candidate_id = $1", [id, name]);
    await this.sql("insert into public.candidate_private_notes (candidate_id, body) values ($1, $2)", [id, `${name} secret`]);
    await this.sql(
      `insert into public.candidate_profiles (candidate_id, version, status, approved_at, headline)
       values ($1, 1, 'approved', now(), $2)`, [id, `${name} headline`]);
    return { id, me, email: `${user}@example.test` };
  }

  async employer(name: string, status = "verified") {
    const user = await this.user();
    const me = { role: "authenticated" as const, user };
    await this.as(me, "select public.choose_side('employer')");
    const [{ id }] = await this.sql<{ id: string }>(
      "insert into public.companies (name, status) values ($1, $2) returning id", [name, status]);
    await this.sql("insert into public.company_members values ($1, $2)", [id, user]);
    const [role] = await this.sql<{ id: string }>(
      "insert into public.roles (company_id, title, status) values ($1, 'Engineer', 'live') returning id", [id]);
    return { id, me, role: role.id };
  }

  async admin() {
    const user = await this.user();
    await this.sql("insert into private.admin_users (user_id) values ($1)", [user]);
    return { role: "authenticated" as const, user, aal: "aal2" as const };
  }

  async match(candidate: string, role: string) {
    const [{ id }] = await this.sql<{ id: string }>(
      "insert into private.matches (role_id, candidate_id) values ($1, $2) returning id", [role, candidate]);
    return { id, card: await this.card(id) };
  }

  async card(match: string) {
    const [{ id }] = await this.sql<{ id: string }>(
      `insert into private.match_cards (match_id, content) values ($1, '{"summary":"Backend engineer"}') returning id`, [match]);
    await this.sql("update private.matches set current_card_id = $2 where id = $1", [match, id]);
    return id;
  }

  async state(match: string) {
    return (await this.sql<{ state: string }>("select state from private.matches where id = $1", [match]))[0].state;
  }
}

export async function world(run: (w: World) => Promise<void>) {
  const db = await pool.connect();
  try {
    await db.query("begin");
    await run(new World(db));
  } finally {
    await db.query("rollback");
    db.release();
  }
}
