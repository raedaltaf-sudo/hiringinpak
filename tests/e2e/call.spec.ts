import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect, type Page, test } from "@playwright/test";
import { expectSound } from "./helpers";

/** One second of quiet, two of a buzzing "voice", then four of quiet. The browser plays it as the microphone, again and again. */
function microphone() {
  const rate = 16_000;
  const wav = Buffer.alloc(44 + rate * 7 * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(rate * 14, 40);
  for (let i = rate; i < rate * 3; i++) wav.writeInt16LE(Math.round(9000 * Math.sin((i / rate) * 2 * Math.PI * 180) * (0.6 + 0.4 * Math.sin((i / rate) * 25))), 44 + i * 2);
  const file = join(mkdtempSync(join(tmpdir(), "mic-")), "speech.wav");
  writeFileSync(file, wav);
  return file;
}

const log = (page: Page) => page.getByRole("list", { name: "Conversation" });

async function phone(allow = true) {
  const browser = await chromium.launch({
    args: ["--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${microphone()}`, ...(allow ? ["--use-fake-ui-for-media-stream"] : ["--deny-permission-prompts"])],
  });
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:3000", viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  return { browser, context, page: await context.newPage() };
}

test.describe("calls", () => {
  // These start their own phone, so running them once is enough.
  test.skip(({ viewport }) => viewport!.width > 400);

  test("a call from hello to a profile, with a lost connection on the way, then carries on in writing", async () => {
    test.setTimeout(120_000);
    const { browser, context, page } = await phone();
    await page.goto("/talk");
    expect((await context.cookies()).filter((c) => c.name.startsWith("sb-"))).toEqual([]);
    await page.getByRole("button", { name: "Agree and call Sana" }).click();
    const call = page.getByRole("dialog", { name: "Call with Sana" });
    await expect(call.getByRole("status")).toHaveText("Sana is speaking");
    await expectSound(page);
    await expect(call.getByRole("status")).toHaveText("Listening. Take your time.", { timeout: 15_000 });
    await expectSound(page);

    // An ID number said out loud never reaches the screen or the database.
    await expect(call.getByText("I built the booking system. My Emirates ID is [removed]").first()).toBeVisible({ timeout: 20_000 });
    await expect(call.getByText("What would you like to earn next?")).toBeVisible({ timeout: 25_000 });

    await context.setOffline(true);
    await expect(call.getByRole("status")).toHaveText(/No connection/, { timeout: 25_000 });
    await context.setOffline(false);
    await expect(call.getByText("Which tools do you use most?")).toBeVisible({ timeout: 30_000 });
    await expect(call.getByRole("button", { name: "Check your profile" })).toBeVisible({ timeout: 30_000 });

    await call.getByRole("button", { name: "End call" }).click();
    await expect(call).toBeHidden();
    const spoken = await log(page).getByText("I built the booking system. My Emirates ID is [removed]", { exact: true }).count();
    expect(spoken).toBeGreaterThanOrEqual(4);
    await page.reload();
    await expect(log(page).getByText("I built the booking system. My Emirates ID is [removed]", { exact: true })).toHaveCount(spoken);
    await expect(page.getByRole("button", { name: "Call Sana" })).toBeVisible();
    await expectSound(page);
    await browser.close();
  });

  test("interrupting stops her at once, and sending early does not wait for a pause", async () => {
    const { browser, page } = await phone();
    // A greeting long enough to interrupt.
    await page.route("**/api/voice/greeting", async (route) => {
      const seconds = 30;
      const wav = Buffer.alloc(44 + 8000 * 2 * seconds);
      wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
      wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
      wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16_000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
      wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
      await route.fulfill({ contentType: "audio/wav", body: wav });
    });
    await page.goto("/talk");
    await page.getByRole("button", { name: "Agree and call Sana" }).click();
    const loaded = page.waitForResponse("**/api/voice/greeting");
    await loaded.catch(() => {});
    await page.waitForTimeout(800);
    await page.getByRole("button", { name: "Interrupt" }).click();
    await expect(page.getByRole("dialog").getByRole("status")).toHaveText("Listening. Take your time.", { timeout: 2000 });
    const heard = page.waitForRequest("**/api/voice/listen", { timeout: 2000 });
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: "I’m done" }).click();
    await heard;
    await browser.close();
  });

  test("a blocked microphone explains itself and typing still works", async () => {
    const { browser, page } = await phone(false);
    await page.goto("/talk");
    await page.getByRole("button", { name: "Agree and call Sana" }).click();
    await expect(page.getByRole("dialog").getByRole("status")).toHaveText(/The microphone is blocked/);
    await expectSound(page);
    await page.getByRole("button", { name: "Go to typing" }).click();
    await page.getByLabel("Your message").fill("I design apps");
    await page.getByRole("button", { name: "Agree and send" }).click();
    await expect(log(page).getByText("[test reply]")).toBeVisible();
    await browser.close();
  });

  test("the phone's own speech can hold a call when there is no voice service", async ({ page }) => {
    // A stand-in for the speech built into Chrome and Safari. It pauses partway, as they do.
    await page.addInitScript(() => {
      const spoken: string[] = [];
      let turn = 0;
      class Recogniser {
        lang = ""; interimResults = false; onresult: ((e: object) => void) | null = null; onend: (() => void) | null = null; stopped = false;
        start() {
          const n = turn++;
          if (n > 1) return; // They have finished talking.
          setTimeout(() => {
            if (this.stopped) return;
            this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: n % 2 ? "in React" : "I built the tracking screen" }], { isFinal: true })] });
            setTimeout(() => this.onend?.(), 50);
          }, 300);
        }
        stop() { this.stopped = true; }
        abort() { this.stopped = true; }
      }
      Object.assign(window, { webkitSpeechRecognition: Recogniser, SpeechRecognition: Recogniser, spoken });
      speechSynthesis.speak = (words) => { spoken.push(words.text); setTimeout(() => words.onend?.(new Event("end") as SpeechSynthesisEvent), 100); };
    });
    await page.goto("http://127.0.0.1:3001/talk");
    await expect(page.getByText("your phone or browser maker turns speech into words")).toBeVisible();
    await page.getByRole("button", { name: "Agree and call Sana" }).click();
    await expect(page.getByRole("dialog").getByText(/I built the tracking screen in React/).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("What part of that did you do yourself?").first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "End call" }).click();
    expect((await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)).join(" ")).toContain("an AI recruiter");
  });
});

test("the voice addresses refuse strangers, other websites and missing consent", async ({ request }) => {
  const origin = "http://127.0.0.1:3000";
  const listen = (headers: Record<string, string>) => request.post("/api/voice/listen", { data: Buffer.alloc(2000), headers: { "content-type": "audio/webm", ...headers } });
  expect((await listen({ origin: "https://evil.example" })).status()).toBe(403);
  const noConsent = await listen({ origin });
  expect([noConsent.status(), await noConsent.json()]).toEqual([403, { code: "agree" }]);
  expect((await listen({ origin, "content-type": "text/html" })).status()).toBe(400);
  expect((await request.post("/api/voice/speak", { data: { text: "hello" }, headers: { origin } })).status()).toBe(403);
  expect((await request.post("/api/voice/speak", { data: { text: "x".repeat(601) }, headers: { origin } })).status()).toBe(400);
});
