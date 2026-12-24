import { parseAmounts } from "@/domain/salary";
import { type AiProvider, callTool } from "./index";

const usage = { model: "fake", input: 0, cached: 0, output: 0, costMicros: 0 };

/**
 * Follows a fixed script. It proves our code works, and nothing about how good the AI is.
 * It copies the person's own words onto the profile instead of understanding them.
 */
export const fakeAi: AiProvider = {
  name: "fake",
  async *converse({ turns, tools, stage }) {
    const save = (name: string, input: unknown) => (stage === "reply" ? null : callTool(tools, name, input));
    const said = turns.filter((turn) => turn.from === "person").map((turn) => turn.text);
    const latest = said.at(-1) ?? "";
    const quote = latest.slice(0, 300).trim();
    const amount = /lac|lakh|\dk\b|aed|dirham/i.test(latest) ? parseAmounts(latest)[0] : undefined;
    if (amount) {
      await save("save_preferences", {
        salary: { min: amount, max: null, currency: "AED", period: "month", basis: "unknown", quote },
      });
    } else {
      await save("save_facts", { facts: [{ kind: said.length === 1 ? "experience" : "skill", statement: quote, quote }] });
    }
    const script = [
      "What part of that did you do yourself?",
      "What would you like to earn next? Try “25k”.",
      "Which tools do you use most?",
    ];
    let next = script[said.length - 1];
    if (!next) {
      await save("finish_profile", { headline: "Test profile", summary: "Written by the test AI from your own words." });
      next = "That is enough for a profile. Check it, and change anything you like.";
    }
    if (typeof stage === "object") return { outcome: "ok", usage };
    for (const [i, word] of `[test reply] You said: ${quote}\n\n${next}`.split(" ").entries()) yield i ? ` ${word}` : word;
    return { outcome: "ok", usage };
  },
  async readImage() {
    return { text: "[test] The test AI cannot read photos. Backend Engineer, 2021 to 2024.", outcome: "ok", usage };
  },
};
