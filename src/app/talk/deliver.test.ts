import { expect, it } from "vitest";
import { deliver, type Delivery } from "./deliver";

const stream = (...lines: object[]) => new Response(lines.map((l) => `${JSON.stringify(l)}\n`).join(""));
const error = (status: number, code: string) => Response.json({ code }, { status });

async function run(...answers: (Response | Error)[]) {
  const sent: string[] = [];
  const events: Delivery[] = [];
  const io = {
    fetch: (async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string).id);
      const next = answers.shift()!;
      if (next instanceof Error) throw next;
      return next;
    }) as unknown as typeof fetch,
    pause: async () => {},
    newId: () => "b",
  };
  for await (const event of deliver({ id: "a", body: "hello" }, undefined, io)) events.push(event);
  return { sent, events: events.map((e) => e.type), last: events.at(-1) };
}

it("asks again with the same id when the connection fails before or during the answer", async () => {
  const result = await run(new Error("offline"), stream({ saved: true }, { text: "Hal" }), error(409, "busy"), stream({ done: "Half and the rest", ready: false }));
  expect(result.sent).toEqual(["a", "a", "a", "a"]);
  expect(result.events).toEqual(["offline", "saved", "text", "offline", "restart", "done"]);
  expect(result.last).toEqual({ type: "done", reply: "Half and the rest", ready: false });
});

it("uses a new id only when the old one belongs to a session this browser never received", async () => {
  expect((await run(error(409, "taken"), stream({ done: "Hi" }))).sent).toEqual(["a", "b"]);
});

it("stops and explains when trying again would not help", async () => {
  expect((await run(error(429, "limit"))).last).toEqual({ type: "problem", problem: "limit" });
  expect((await run(stream({ saved: true }, { failed: true }))).last).toEqual({ type: "problem", problem: "failed" });
});
