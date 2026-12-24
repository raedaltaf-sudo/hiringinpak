import "server-only";
import { env } from "@/config/env";
import { fakeAi } from "./fake";

export type Turn = { from: "person" | "agent"; text: string };

/** What the app needs from a language model. Milestone 2 adds tools and the Claude version. */
export interface AiProvider {
  name: string;
  reply(input: { instructions: string; turns: Turn[] }): AsyncIterable<string>;
}

export function ai(): AiProvider {
  switch (env().AI_PROVIDER) {
    case "fake":
      return fakeAi;
  }
}
