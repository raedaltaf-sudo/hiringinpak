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

  it("names what is missing without printing any value", () => {
    const run = () => parseEnv({ ...local, SUPABASE_URL: undefined });
    expect(run).toThrow(/SUPABASE_URL/);
    expect(run).not.toThrow(/super-secret-value/);
  });
});
