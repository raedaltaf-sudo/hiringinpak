import { createHmac, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import pg from "pg";

const inbox = "http://127.0.0.1:54324/api/v1";
export const newEmail = () => `${randomUUID()}@example.test`;

/** Looks behind the app, at the local database. */
export async function query(text: string, values: unknown[]) {
  const db = new pg.Client("postgresql://postgres:postgres@127.0.0.1:54322/postgres");
  await db.connect();
  try { return (await db.query(text, values)).rows; } finally { await db.end(); }
}

/** Reads the newest code from the local inbox. */
export async function codeFor(email: string) {
  let code: string | undefined;
  await expect(async () => {
    const list = await (await fetch(`${inbox}/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    const message = await (await fetch(`${inbox}/message/${list.messages[0].ID}`)).json();
    code = message.Text.match(/\b\d{6}\b/)?.[0];
    expect(code).toBeTruthy();
  }).toPass({ timeout: 10_000 });
  return code!;
}

export async function signIn(page: Page, email: string, path = "/sign-in") {
  await page.goto(path);
  await page.getByLabel(/email address/i).fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  // The field appears only after the new email is sent, so an older code is not picked up.
  await page.getByLabel("6-digit code").waitFor();
  await page.getByLabel("6-digit code").fill(await codeFor(email));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL("**/account");
}

/** No accessibility violations, and nothing wider than the screen. */
export async function expectSound(page: Page) {
  // Next.js swaps the title for a moment when a form refreshes the page.
  await expect(page).toHaveTitle(/./);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

/** What an authenticator app would show. */
export function totp(key: string, at = Date.now()) {
  const bits = [...key].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const secret = Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const hash = createHmac("sha1", secret).update(counter).digest();
  const value = hash.readUInt32BE(hash[19] & 15) & 0x7fffffff;
  return String(value % 1_000_000).padStart(6, "0");
}
