import type { AiProvider } from "./index";

/** Same input, same answer. It proves our code works, and nothing about how good the AI is. */
export const fakeAi: AiProvider = {
  name: "fake",
  async *reply({ turns }) {
    const last = turns.findLast((turn) => turn.from === "person")?.text ?? "";
    const words = `[test reply] You said: ${last}`.split(" ");
    for (const [i, word] of words.entries()) yield i ? ` ${word}` : word;
  },
};
