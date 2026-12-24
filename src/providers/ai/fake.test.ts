import { expect, it } from "vitest";
import { z } from "zod";
import { fakeAi } from "./fake";
import { callTool, type Tool } from "./index";

it("streams a repeatable reply that is clearly marked as a test", async () => {
  const run = async () => {
    const parts: string[] = [];
    for await (const part of fakeAi.converse({ instructions: "", cv: null, notes: "{}", tools: [], turns: [{ from: "person", text: "Main backend karti hoon" }] })) parts.push(part);
    return parts;
  };
  const parts = await run();
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.join("")).toMatch(/^\[test reply\] You said: Main backend karti hoon/);
  expect(await run()).toEqual(parts);
});

it("never runs a tool on input that does not fit", async () => {
  let ran = 0;
  const tool: Tool = { name: "add", description: "", schema: z.object({ n: z.number() }), run: async () => { ran++; return "done"; } };
  expect((await callTool([tool], "add", { n: "1; drop table" })).failed).toBe(true);
  expect((await callTool([tool], "approve", {})).failed).toBe(true);
  expect(ran).toBe(0);
  expect(await callTool([tool], "add", { n: 1 })).toEqual({ text: "done", failed: false });
});
