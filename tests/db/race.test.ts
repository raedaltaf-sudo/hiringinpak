import { afterAll, expect, it } from "vitest";
import { pool, World } from "./helpers";

afterAll(() => pool.end());

/** Needs two real connections, so this test saves its data and removes it afterwards. */
it("never introduces someone to a company they block at the same moment", async () => {
  const [one, two] = [await pool.connect(), await pool.connect()];
  const [a, b] = [new World(one), new World(two)];
  const users: string[] = [];
  const companies: string[] = [];
  try {
    for (let round = 0; round < 10; round++) {
      await one.query("begin");
      const candidate = await a.candidate("Ayesha");
      const employer = await a.employer(`Race ${round}`);
      const admin = await a.admin();
      const match = await a.match(candidate.id, employer.role);
      await a.as(admin, "select public.review_match($1, $2, true, 'Evidence checked by hand')", [match.id, match.card]);
      await a.as(candidate.me, "select public.answer_offer($1, $2, true)", [match.id, match.card]);
      await one.query("commit");
      users.push(candidate.me.user, employer.me.user, admin.user);
      companies.push(employer.id);

      const attempt = async (w: World, run: () => Promise<unknown>) => {
        await w.db.query("begin");
        try { await run(); await w.db.query("commit"); return "done"; }
        catch (error) { await w.db.query("rollback"); return (error as Error).message; }
      };
      const [introduce, block] = await Promise.all([
        attempt(a, () => a.as(employer.me, "select public.answer_card($1, true)", [match.id])),
        attempt(b, () => b.as(candidate.me, "insert into public.company_blocks (candidate_id, company_name) values ($1, $2)", [candidate.id, `Race ${round}`])),
      ]);
      expect(block).toBe("done");
      expect(introduce).not.toMatch(/deadlock/);
      expect(await a.state(match.id)).toBe("withdrawn");
    }
  } finally {
    await one.query("delete from public.companies where id = any($1)", [companies]);
    await one.query("delete from auth.users where id = any($1)", [users]);
    one.release();
    two.release();
  }
});
