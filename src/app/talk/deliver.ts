/** `call` marks words spoken on a call, so the reply is written to be heard. */
export type Unsent = { id: string; body: string; call?: boolean };
export type Problem = "failed" | "limit" | "full" | "stale" | "employer";
export type Delivery =
  | { type: "saved" } | { type: "text"; text: string } | { type: "restart" } | { type: "offline" }
  | { type: "renamed"; id: string } | { type: "done"; reply: string; ready: boolean } | { type: "problem"; problem: Problem };

type Tools = { fetch: typeof fetch; pause(ms: number): Promise<void>; newId(): string };

/**
 * Sends one message and keeps trying until it is answered. Repeating the same id is
 * safe, so a lost connection at any point is handled by simply asking again.
 */
export async function* deliver(message: Unsent, agree: string | undefined, { fetch, pause, newId }: Tools): AsyncGenerator<Delivery> {
  let { id } = message;
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch("/api/talk", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, body: message.body, agree, call: message.call }),
      });
      if (response.ok) {
        for await (const event of lines(response.body!)) {
          if (event.saved) { attempt = 0; yield { type: "saved" }; }
          if (event.text) yield { type: "text", text: event.text };
          if (event.failed) return yield { type: "problem", problem: "failed" };
          if (event.done) return yield { type: "done", reply: event.done, ready: Boolean(event.ready) };
        }
        throw new Error("The answer was cut off");
      }
      const { code } = (await response.json().catch(() => ({}))) as { code?: string };
      if (code === "busy") {
        yield { type: "restart" };
        await pause(1500);
      } else if (code === "taken") {
        // The first request got through but its reply, with our session, did not.
        yield { type: "renamed", id: (id = newId()) };
      } else if (code === "limit" || code === "full" || code === "employer") {
        return yield { type: "problem", problem: code };
      } else {
        return yield { type: "problem", problem: code === "stale" || code === "agree" ? "stale" : "failed" };
      }
    } catch {
      yield { type: "offline" };
      await pause(Math.min(1000 * 2 ** attempt, 20_000));
    }
  }
}

type Line = { saved?: boolean; text?: string; done?: string; ready?: boolean; failed?: boolean };

async function* lines(body: ReadableStream<Uint8Array>): AsyncGenerator<Line> {
  const reader = body.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>).getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const parts = (rest + value).split("\n");
    rest = parts.pop()!;
    for (const part of parts) if (part) yield JSON.parse(part) as Line;
  }
}
