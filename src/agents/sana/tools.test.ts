import { expect, it } from "vitest";
import { callTool } from "@/providers/ai";
import { type Notebook, sanaTools } from "./tools";

function setup(said: string[], cv: string | null = null) {
  const calls: unknown[][] = [];
  const notebook = new Proxy({}, { get: (_, name) => async (...args: unknown[]) => { calls.push([name, ...args]); return true; } }) as Notebook;
  const tools = sanaTools(notebook, said, cv);
  return { calls, use: async (name: string, input: unknown) => (await callTool(tools, name, input)).text };
}
const fact = (statement: string, quote: string) => ({ facts: [{ kind: "skill", statement, quote }] });
const salary = (min: number, quote: string, max: number | null = null) => ({ salary: { min, max, currency: "AED", period: "month", basis: "total", quote } });

it("saves only what the person's words or CV support", async () => {
  const { calls, use } = setup(["Go mein likhta hoon"], "Kubernetes in production");
  expect(await use("save_facts", fact("Writes Go", "Go mein likhta hoon"))).toMatch(/^Saved/);
  expect(await use("save_facts", fact("Runs Kubernetes", "Kubernetes in production"))).toMatch(/^Saved/);
  expect(await use("save_facts", fact("Led ten people", "ten people"))).toMatch(/^Not saved/);
  expect(calls.map(([, saved]) => (saved as { source: string }).source)).toEqual(["conversation", "cv"]);
});

it("does not save personal details, even when quoted correctly", async () => {
  const { calls, use } = setup(["I am married, call 0300-1234567"]);
  await use("save_facts", fact("Is married", "I am married"));
  await use("save_private_note", { note: "She is married" });
  await use("finish_profile", { headline: "Engineer", summary: "Call 0300-1234567" });
  expect(calls).toEqual([]);
});

it("does not save a salary that differs from what was said, or one found only in the CV", async () => {
  const { calls, use } = setup(["I want 25k", "between twenty and twenty five thousand"], "Salary 90k");
  expect(await use("save_preferences", salary(250_000, "25k"))).toMatch(/does not match/);
  expect(await use("save_preferences", salary(90_000, "90k"))).toMatch(/not in their messages/);
  expect(await use("save_preferences", salary(25_000, "25k"))).toBe("Saved.");
  expect(await use("save_preferences", salary(20_000, "between twenty and twenty five thousand", 25_000))).toBe("Saved.");
  expect(calls).toHaveLength(2);
});

it("has no tool that approves, shares or matches", () => {
  const names = sanaTools({} as Notebook, [], null).map((tool) => tool.name);
  expect(names).toEqual(["save_facts", "remove_fact", "save_preferences", "save_private_note", "block_company", "finish_profile", "ask_for_person"]);
});
