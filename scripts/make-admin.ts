/** Makes an existing local account an admin: pnpm local:admin you@example.com */
import pg from "pg";

const email = process.argv[2]?.toLowerCase();
if (!email) throw new Error("Give the email address of an account that has signed in at least once.");
const db = new pg.Client("postgresql://postgres:postgres@127.0.0.1:54322/postgres");
await db.connect();
const { rowCount } = await db.query(
  "insert into private.admin_users (user_id) select id from auth.users where email = $1 on conflict do nothing", [email]);
const { rowCount: found } = await db.query("select 1 from auth.users where email = $1", [email]);
await db.end();
console.log(!found ? `No account for ${email}. Sign in with it first.` : rowCount ? `${email} is now an admin.` : `${email} was already an admin.`);
if (!found) process.exitCode = 1;
