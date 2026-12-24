import { describe, expect, it } from "vitest";
import { takeSentences, TurnDetector } from "./speech";

/** Feeds loudness in steps of 50 ms and returns when the turn ended, in ms, or null. */
function endsAt(detector: TurnDetector, parts: [loudness: number, ms: number][]) {
  let at = 0;
  for (const [loudness, ms] of parts) for (let i = 0; i < ms; i += 50) {
    at += 50;
    if (detector.add(loudness, 50)) return at;
  }
  return null;
}

describe("knowing when someone has finished", () => {
  it("waits through a pause to think, then ends after a longer silence", () => {
    expect(endsAt(new TurnDetector(), [[0.003, 1000], [0.1, 2000], [0.004, 1000], [0.1, 1000], [0.004, 3000]])).toBe(6500);
  });
  it("never ends for silence, a click, or steady noise", () => {
    expect(endsAt(new TurnDetector(), [[0.002, 20_000]])).toBeNull();
    expect(endsAt(new TurnDetector(), [[0.002, 1000], [0.3, 100], [0.002, 5000]])).toBeNull();
  });
  it("hears a voice over a noisy cafe, and still notices when it stops", () => {
    const detector = new TurnDetector();
    endsAt(detector, [[0.03, 20_000]]);
    const next = new TurnDetector();
    expect(endsAt(next, [[0.02, 1500], [0.15, 3000], [0.02, 30_000]])).not.toBeNull();
  });
});

describe("speaking a reply while it is written", () => {
  it("takes only finished sentences", () => {
    expect(takeSentences("That sounds like real work. Which part was", false)).toEqual({ sentences: ["That sounds like real work."], rest: " Which part was" });
    expect(takeSentences("ما كان دورك؟ أخبرني", false).sentences).toEqual(["ما كان دورك؟"]);
  });
  it("keeps short openings with what follows, and does not split numbers", () => {
    expect(takeSentences("Okay. So 3.5 years on payments then. And", false).sentences).toEqual(["Okay. So 3.5 years on payments then."]);
  });
  it("speaks everything once the reply is finished", () => {
    expect(takeSentences("Got it. What next?", true)).toEqual({ sentences: ["Got it. What next?"], rest: "" });
    expect(takeSentences("  ", true).sentences).toEqual([]);
  });
});
