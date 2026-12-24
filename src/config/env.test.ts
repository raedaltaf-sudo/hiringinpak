import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

const local = {
  SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_PUBLISHABLE_KEY: "a",
  SUPABASE_SECRET_KEY: "super-secret-value",
  AI_PROVIDER: "fake",
};

describe("parseEnv", () => {
  it("allows fakes with a local database", () => {
    expect(parseEnv(local).AI_PROVIDER).toBe("fake");
  });

  it.each([
    ["a hosted database", { SUPABASE_URL: "https://abc.supabase.co" }],
    ["a look-alike address", { SUPABASE_URL: "https://localhost.example.com" }],
    ["a hosting platform", { VERCEL: "1" }],
  ])("refuses fakes with %s", (_name, change) => {
    expect(() => parseEnv({ ...local, ...change })).toThrow(/Refusing to start/);
  });

  it("allows Claude with a hosted database only when everything is set", () => {
    const hosted = { ...local, SUPABASE_URL: "https://abc.supabase.co", AI_PROVIDER: "claude" };
    expect(() => parseEnv(hosted)).toThrow(/ANTHROPIC_API_KEY.*AI_CONVERSATION_MODEL/);
    const env = parseEnv({ ...hosted, ANTHROPIC_API_KEY: "k", AI_CONVERSATION_MODEL: "m", AI_CONVERSATION_PRICE: "4/0.2/20", AI_READING_MODEL: "r", AI_READING_PRICE: "1/0.1/5" });
    expect(env.AI_CONVERSATION_PRICE).toEqual({ input: 4, cached: 0.2, output: 20 });
  });

  it("uses the browser's own speech unless a voice service is fully set up", () => {
    expect(parseEnv(local).VOICE_PROVIDER).toBe("browser");
    expect(() => parseEnv({ ...local, VOICE_PROVIDER: "elevenlabs" })).toThrow(/ELEVENLABS_API_KEY.*VOICE_ID/);
    expect(parseEnv({ ...local, VOICE_PROVIDER: "elevenlabs", ELEVENLABS_API_KEY: "k", VOICE_ID: "v1" }).VOICE_SAY_PRICE).toBeGreaterThan(0);
    const hosted = { ...local, VERCEL: "1", AI_PROVIDER: "claude", ANTHROPIC_API_KEY: "k", AI_CONVERSATION_MODEL: "m", AI_CONVERSATION_PRICE: "4/0.2/20", AI_READING_MODEL: "r", AI_READING_PRICE: "1/0.1/5" };
    expect(() => parseEnv({ ...hosted, VOICE_PROVIDER: "fake" })).toThrow(/Refusing to start/);
  });

  it("names what is missing without printing any value", () => {
    const run = () => parseEnv({ ...local, SUPABASE_URL: undefined });
    expect(run).toThrow(/SUPABASE_URL/);
    expect(run).not.toThrow(/super-secret-value/);
  });
});
