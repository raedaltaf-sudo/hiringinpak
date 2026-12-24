/**
 * Decides when someone has finished talking, from how loud each moment is.
 * It learns the room's background noise, and waits through short pauses to think.
 */
export class TurnDetector {
  private noise = 0.008;
  private spoken = 0;
  private quiet = 0;

  constructor(private readonly pause = 1500, private readonly least = 250) {}

  get talking() { return this.spoken >= this.least; }

  /** `loudness` is the root mean square of the sound, from 0 to 1. Returns true once their turn is over. */
  add(loudness: number, ms: number) {
    const loud = loudness > Math.max(0.012, this.noise * 2.5);
    // Quiet moments set the background quickly. It creeps up slowly, so a loud room is learned but speech is not.
    this.noise = loudness < this.noise ? this.noise * 0.8 + loudness * 0.2 : this.noise * (1 + ms / 12_000);
    if (loud) {
      this.spoken += ms;
      this.quiet = 0;
    } else {
      this.quiet += ms;
      // A click or a cough is not a turn.
      if (!this.talking && this.quiet > 400) this.spoken = 0;
    }
    return this.talking && this.quiet >= this.pause;
  }
}

/** Takes the finished sentences off the front of a reply that is still being written, so they can be spoken early. */
export function takeSentences(text: string, finished: boolean): { sentences: string[]; rest: string } {
  const sentences: string[] = [];
  let start = 0;
  for (const match of text.matchAll(/[.!?؟۔।](?=\s)|\n+/g)) {
    const end = match.index + match[0].length;
    // Very short pieces, such as "Dr." or "Okay.", sound better joined to what follows.
    if (text.slice(start, end).trim().length < 12) continue;
    sentences.push(text.slice(start, end).trim());
    start = end;
  }
  const rest = text.slice(start);
  if (!finished) return { sentences, rest };
  if (rest.trim()) sentences.push(rest.trim());
  return { sentences, rest: "" };
}
