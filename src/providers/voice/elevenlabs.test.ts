import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { elevenLabs } from "./elevenlabs";

/** Checks what we send against the service's published types. Only a real call can show that it agrees. */
beforeAll(() => {
  Object.assign(process.env, {
    SUPABASE_URL: "http://127.0.0.1:1", SUPABASE_PUBLISHABLE_KEY: "a", SUPABASE_SECRET_KEY: "b", AI_PROVIDER: "fake",
    VOICE_PROVIDER: "elevenlabs", ELEVENLABS_API_KEY: "secret-key", VOICE_ID: "voice1",
  });
});
afterEach(() => vi.unstubAllGlobals());

function answer(response: Response) {
  const call = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => response);
  vi.stubGlobal("fetch", call);
  return call;
}

it("sends a recording and returns the words and the cost of its length", async () => {
  const call = answer(Response.json({ text: " I want 25000 ", audio_duration_secs: 36 }));
  expect(await elevenLabs.hear(new Uint8Array([1, 2]), "audio/mp4")).toMatchObject({ text: "I want 25000", costMicros: 5000 });
  const [url, init] = call.mock.calls[0];
  expect(url).toBe("https://api.elevenlabs.io/v1/speech-to-text");
  const form = init.body as FormData;
  expect([form.get("model_id"), form.get("numbers_format"), (form.get("file") as File).type]).toEqual(["scribe_v3", "digits", "audio/mp4"]);
});

it("reads words aloud with the chosen voice", async () => {
  const call = answer(new Response("sound"));
  const spoken = await elevenLabs.say("Hello there");
  expect(await new Response(spoken.audio).text()).toBe("sound");
  const [url, init] = call.mock.calls[0];
  expect(url).toContain("/text-to-speech/voice1/stream?output_format=mp3");
  expect(JSON.parse(init.body as string)).toEqual({ text: "Hello there", model_id: "eleven_flash_v2_5" });
  expect((init.headers as Record<string, string>)["xi-api-key"]).toBe("secret-key");
});

it("reports only the status when the service refuses, never what was said or the key", async () => {
  answer(new Response("quota: Hello there", { status: 401 }));
  await expect(elevenLabs.say("Hello there")).rejects.toThrow(/^Voice service answered 401$/);
});
