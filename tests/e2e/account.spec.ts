import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { codeFor, expectSound, newEmail, query, signIn, totp } from "./helpers";

const settings = Object.fromEntries(readFileSync(".env.local", "utf8").split("\n").filter(Boolean)
  .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));

test("a candidate creates an account, signs out, returns and deletes it", async ({ page }) => {
  const email = newEmail();
  await page.goto("/sign-in?as=candidate");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText(email)).toBeVisible();
  await expectSound(page);
  await page.getByLabel("6-digit code").fill(await codeFor(email));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Your account", level: 1 })).toBeVisible();
  await expectSound(page);

  const cookies = (await page.context().cookies()).filter((c) => c.name.startsWith("sb-"));
  expect(cookies.length).toBeGreaterThan(0);
  expect(cookies.every((c) => c.httpOnly)).toBe(true);

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(/\/$/);
  await page.goto("/account");
  await expect(page).toHaveURL(/sign-in/);

  // Supabase allows one email a second to the same address.
  await page.waitForTimeout(1100);
  await signIn(page, email);
  await expect(page.getByRole("heading", { name: "Your account", level: 1 })).toBeVisible();

  await page.getByText("Delete your account").click();
  await page.getByLabel("I understand this is permanent").check();
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.waitForURL(/\/$/);
  expect(await query("select 1 from auth.users where email = $1", [email])).toEqual([]);
  expect(await query("select 1 from public.candidate_identity where email = $1", [email])).toEqual([]);
});

test("someone who signs in directly is asked what brings them here", async ({ page }) => {
  await signIn(page, newEmail());
  await expect(page.getByRole("heading", { name: "What brings you here?" })).toBeVisible();
  await expectSound(page);
  await page.getByRole("button", { name: "I’m hiring" }).click();
  await expect(page.getByRole("heading", { name: "Your employer account is ready" })).toBeVisible();
});

test("explains a bad email and a wrong code, and lets the person start again", async ({ page }) => {
  const email = newEmail();
  await page.goto("/sign-in");
  await page.getByLabel("Email address").fill("not an email");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText("Enter an email address, like")).toBeVisible();
  await expectSound(page);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  const code = await codeFor(email);
  await page.getByLabel("6-digit code").fill(code === "000000" ? "111111" : "000000");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("That code is wrong or has expired")).toBeVisible();
  await expectSound(page);
  await page.getByRole("button", { name: /Use a different email/ }).click();
  await expect(page.getByLabel("Email address")).toHaveValue(email);
});

test("stops repeated code requests for one address", async ({ page }) => {
  const email = newEmail();
  await page.goto("/sign-in");
  for (let i = 0; i < 6; i++) {
    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Email me a code" }).click();
    if (i < 5) {
      await page.getByRole("button", { name: /Use a different email/ }).click();
      await page.waitForTimeout(1100);
    }
  }
  await expect(page.getByText("Too many attempts")).toBeVisible();
});

test("admin pages are hidden from others and need two-factor sign-in", async ({ page }) => {
  const email = newEmail();
  await signIn(page, email, "/sign-in?as=employer");
  expect((await page.goto("/admin"))!.status()).toBe(404);

  await query("insert into private.admin_users (user_id) select id from auth.users where email = $1", [email]);
  await page.goto("/admin");
  await expect(page).toHaveURL(/admin\/verify/);
  await page.getByRole("button", { name: "Set up two-factor sign-in" }).click();
  const key = await page.locator("code").innerText();
  await expectSound(page);
  await page.getByLabel("6-digit code").fill("000000");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("That code did not work")).toBeVisible();
  await page.getByLabel("6-digit code").fill(totp(key));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Companies waiting for verification")).toBeVisible();

  const reason = `Please call me ${newEmail()}`;
  const [{ id }] = await query("with u as (insert into auth.users (id, is_anonymous) values (gen_random_uuid(), true) returning id), a as (insert into public.accounts (user_id, side) select id, 'candidate' from u returning user_id) insert into public.candidates (user_id) select user_id from a returning id", []);
  await query("insert into public.candidate_identity (candidate_id) values ($1)", [id]);
  await query("insert into public.handoffs (candidate_id, reason) values ($1, $2)", [id, reason]);
  await page.reload();
  const request = page.getByRole("listitem").filter({ hasText: reason });
  await expect(request.getByText("No email given")).toBeVisible();
  await expectSound(page);
  await request.getByRole("button", { name: "Mark as done" }).click();
  await expect(request).toHaveCount(0);
  await expectSound(page);
});

test("the public API gives nothing to visitors and does not allow password sign-up without confirming the email", async () => {
  const visitor = createClient(settings.SUPABASE_URL, settings.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  for (const table of ["accounts", "candidate_identity", "candidate_private_notes", "companies"]) {
    const { data, error } = await visitor.from(table).select("*");
    expect(data).toBeNull();
    expect(error?.code, table).toBe("42501");
  }
  expect((await visitor.schema("private").from("matches").select("*")).error).toBeTruthy();
  const { data } = await visitor.auth.signUp({ email: newEmail(), password: "a-long-password-that-meets-the-minimum-1!" });
  expect(data.session).toBeNull();
});
