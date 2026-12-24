import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { strToU8, zipSync } from "fflate";
import { codeFor, expectSound, newEmail, query, signIn } from "./helpers";

const box = (page: Page) => page.getByLabel("Your message");
async function say(page: Page, text: string) {
  await box(page).fill(text);
  await page.getByRole("button", { name: /^(Agree and send|Send)$/ }).click();
}
/** Only the visible conversation. Screen readers also get a separate announcement. */
const log = (page: Page) => page.getByRole("list", { name: "Conversation" });
const answers = (page: Page) => log(page).getByText("[test reply]");

async function saveWith(page: Page, email: string) {
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("6-digit code").waitFor();
  await page.getByLabel("6-digit code").fill(await codeFor(email));
  await page.getByRole("button", { name: "Continue" }).click();
}

test("from the home page to an approved profile, losing the connection on the way", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Talk to Sana" }).first().click();
  await expect(page.getByText("what are you working on these days")).toBeVisible();
  await expect(page.getByText("If you agree, we store the words of this conversation")).toBeVisible();
  expect((await context.cookies()).filter((c) => c.name.startsWith("sb-"))).toEqual([]);
  await expectSound(page);

  await say(page, "I designed the payments system myself");
  await expect(answers(page)).toHaveCount(1);
  await expectSound(page);

  await context.setOffline(true);
  await say(page, "Mostly Node and Postgres");
  await expect(page.getByText("No connection. Your message is kept on this device")).toBeVisible();
  await expectSound(page);
  await context.setOffline(false);
  await expect(answers(page)).toHaveCount(2);
  await say(page, "25k, hybrid, Marina or Internet City");
  await expect(answers(page)).toHaveCount(3);
  await expect(page.getByText("This conversation is only on this device")).toBeVisible();

  // Closing the page and coming back shows everything, once.
  await page.reload();
  await expect(answers(page)).toHaveCount(3);
  await expect(log(page).getByText("Mostly Node and Postgres", { exact: true })).toHaveCount(1);
  await say(page, "TypeScript bhi");
  await page.getByRole("link", { name: "Check your profile" }).click();

  await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();
  await expect(page.getByText("AED 25,000")).toBeVisible();
  await expect(page.getByText("You said:").first()).toBeVisible();
  await expectSound(page);

  const email = newEmail();
  await page.getByRole("link", { name: "Save with your email" }).click();
  await saveWith(page, email);
  await expect(page.getByRole("heading", { name: "Is this right?" })).toBeVisible();

  const line = page.getByRole("listitem").filter({ hasText: "Mostly Node and Postgres" });
  await line.getByText("Change", { exact: true }).click();
  await line.getByLabel("Change this line").fill("Married, call 050 123 4567");
  await line.getByRole("button", { name: "Save" }).click();
  await expect(line.getByText("That was not saved")).toBeVisible();
  await line.getByLabel("Change this line").fill("Uses Node and Postgres daily");
  await line.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("You wrote this")).toBeVisible();

  await page.getByLabel("Company name").fill("Old Employer Ltd");
  await page.getByRole("button", { name: "Block company" }).click();
  await expect(page.getByText("Old Employer Ltd")).toBeVisible();

  await page.getByLabel("Your name").fill("Ayesha Test");
  await page.getByRole("button", { name: "Approve my profile" }).click();
  await expect(page.getByText("You approved this. No employer can see it.")).toBeVisible();
  await expect(page.getByText("Change", { exact: true })).toHaveCount(0);
  await expectSound(page);

  await page.goto("/account");
  await expectSound(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download your data" }).click()]);
  const data = JSON.parse(readFileSync((await download.path())!, "utf8"));
  expect(data.signed_in_as).toBe(email);
  expect(data.conversation).toHaveLength(8);
  expect(data.profiles[0]).toMatchObject({ status: "approved" });
  expect(data.blocked_companies[0].company_name).toBe("Old Employer Ltd");
  expect(data.contact_details[0].full_name).toBe("Ayesha Test");

  await page.getByText("Delete your account").click();
  await page.getByLabel("I understand this is permanent").check();
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.waitForURL(/\/$/);
  expect(await query("select 1 from auth.users where email = $1", [email])).toEqual([]);
});

test("a message sent just before the phone dies is answered once when the person returns", async ({ page }) => {
  await page.goto("/talk");
  await say(page, "Main designer hoon");
  await expect(answers(page)).toHaveCount(1);
  // The request reaches the server, but this page never hears back.
  await page.route("**/api/talk", async (route) => {
    await route.fetch().catch(() => {});
    await route.abort();
  });
  await say(page, "Figma aur research");
  await expect(page.getByText("No connection")).toBeVisible();
  await page.unroute("**/api/talk");
  await page.reload();
  await expect(answers(page)).toHaveCount(2);
  await expect(log(page).getByText("Figma aur research", { exact: true })).toHaveCount(1);
});

test("reads a Word CV without keeping personal details, and rejects other files", async ({ page }) => {
  await page.goto("/talk");
  await say(page, "My Emirates ID is 784-1991-1234567-1");
  await expect(answers(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Add your CV" }).click();
  await expect(page.getByText("never keep the file")).toBeVisible();
  await expectSound(page);

  const file = page.locator("input[type=file]");
  await file.setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: Buffer.from("MZ not a pdf") });
  await expect(page.getByText("We couldn’t find text in that file")).toBeVisible();

  const paragraphs = ["Father's Name: Imran Khan", "Emirates ID: 784-1991-1234567-1", "Nationality: Jordanian", "ayesha@example.com", "Backend Engineer at a logistics company, built the dispatch system in Go"];
  const xml = `<w:document><w:body>${paragraphs.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join("")}</w:body></w:document>`;
  await file.setInputFiles({ name: "cv.docx", mimeType: "application/octet-stream", buffer: Buffer.from(zipSync({ "word/document.xml": strToU8(xml) })) });
  await expect(log(page).getByText("I’ve added my CV.", { exact: true })).toBeVisible();
  await expect(answers(page)).toHaveCount(2);

  const data = JSON.stringify(await page.evaluate(async () => (await fetch("/account/export")).json()));
  expect(data).toContain("built the dispatch system in Go");
  for (const gone of ["1234567", "Imran", "Jordanian", "ayesha@"]) expect(data).not.toContain(gone);
});

test("saving with an email that already has an account keeps the right conversation and reveals nothing early", async ({ page, browser }) => {
  const email = newEmail();
  await signIn(page, email, "/sign-in?as=candidate");

  const phone = await (await browser.newContext()).newPage();
  await phone.goto("/talk");
  await say(phone, "First conversation");
  await expect(answers(phone)).toHaveCount(1);
  await phone.waitForTimeout(1100);
  await phone.goto("/sign-in?next=talk");
  await expect(phone.getByRole("heading", { name: "Save your conversation" })).toBeVisible();
  await saveWith(phone, email);
  await phone.waitForURL("**/talk");
  await expect(log(phone).getByText("First conversation", { exact: true })).toBeVisible();

  // The first device is signed in to the same account, so it now has the conversation too.
  await page.goto("/talk");
  await expect(log(page).getByText("First conversation", { exact: true })).toBeVisible();

  const third = await (await browser.newContext()).newPage();
  await third.goto("/talk");
  await say(third, "Another conversation");
  await expect(answers(third)).toHaveCount(1);
  await third.waitForTimeout(1100);
  await third.goto("/sign-in?next=talk");
  await saveWith(third, email);
  await expect(third.getByText("so we opened that one")).toBeVisible();
  await expectSound(third);
});

test("the conversation address refuses other websites, strangers and missing consent", async ({ request }) => {
  const data = { id: crypto.randomUUID(), body: "hello" };
  const post = (headers: Record<string, string>) => request.post("/api/talk", { data, headers });
  expect((await post({ origin: "https://evil.example" })).status()).toBe(403);
  const noConsent = await post({ origin: "http://127.0.0.1:3000" });
  expect([noConsent.status(), await noConsent.json()]).toEqual([403, { code: "agree" }]);
  expect((await request.post("/api/cv", { data: "x", headers: { origin: "http://127.0.0.1:3000" } })).status()).toBe(403);
  expect((await request.get("/account/export")).status()).toBe(404);
});
