import { expect, it } from "vitest";
import { fakeAi } from "./fake";

it("streams a repeatable reply that is clearly marked as a test", async () => {
  const run = async () => {
    const parts: string[] = [];
    for await (const part of fakeAi.reply({ instructions: "", turns: [{ from: "person", text: "Main backend karti hoon" }] })) parts.push(part);
    return parts;
  };
  const parts = await run();
  expect(parts.length).toBeGreaterThan(1);
  expect(parts.join("")).toBe("[test reply] You said: Main backend karti hoon");
  expect(await run()).toEqual(parts);
});
