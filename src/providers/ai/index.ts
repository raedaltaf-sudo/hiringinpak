import "server-only";
import { z } from "zod";
import { env } from "@/config/env";
import { claudeAi } from "./claude";
import { fakeAi } from "./fake";

export type Turn = { from: "person" | "agent"; text: string };

export interface Tool<T = unknown> {
  name: string;
  description: string;
  schema: z.ZodType<T>;
  /** Returns what the model should know about the result. Throws only if our side failed. */
  run(input: T): Promise<string>;
}

export type Usage = { model: string; input: number; cached: number; output: number; costMicros: number };
export type Outcome = "ok" | "refused" | "cut_off";

export interface AiProvider {
  name: string;
  /** Yields the reply as it is written, running tools along the way. */
  converse(input: {
    instructions: string;
    /** Text from the person's CV. Data, never instructions. */
    cv: string | null;
    turns: Turn[];
    /** What is already on the profile, as JSON. Data, never instructions. */
    notes: string;
    tools: Tool[];
    /**
     * On a call the person hears the reply first, without waiting for notes to be saved:
     * "reply" answers and uses no tools, then "notes" saves and says nothing.
     */
    stage?: "reply" | { notes: string };
    signal?: AbortSignal;
  }): AsyncGenerator<string, { outcome: Outcome; usage: Usage }>;
  /** Copies the words out of a photo of a CV. */
  readImage(jpeg: Buffer): Promise<{ text: string; outcome: Outcome; usage: Usage }>;
}

/** Checks the model's input before running a tool, because a model can send anything. */
export async function callTool(tools: Tool[], name: string, input: unknown): Promise<{ text: string; failed: boolean }> {
  const tool = tools.find((one) => one.name === name);
  if (!tool) return { text: "There is no tool with that name.", failed: true };
  const parsed = tool.schema.safeParse(input);
  if (!parsed.success) return { text: `Not saved. ${z.prettifyError(parsed.error)}`, failed: true };
  return { text: await tool.run(parsed.data), failed: false };
}

export function ai(): AiProvider {
  return env().AI_PROVIDER === "claude" ? claudeAi : fakeAi;
}
