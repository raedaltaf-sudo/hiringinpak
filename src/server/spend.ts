import "server-only";
import { env } from "@/config/env";
import type { Outcome, Usage } from "@/providers/ai";
import { asServer } from "./supabase";

export async function withinDailySpend() {
  const { data, error } = await asServer().rpc("ai_spend_today");
  if (error) throw new Error("Spending check failed");
  return (data as number) < env().AI_DAILY_LIMIT_USD * 1e6;
}

/** Cost and speed only, never what was said. */
export async function recordAiCall(call: {
  message: string | null; purpose: string; provider: string; promptVersion: string; outcome: Outcome | "failed"; usage: Usage; started: number;
}) {
  const { usage } = call;
  const { error } = await asServer().rpc("record_ai_call", {
    p_message: call.message, p_purpose: call.purpose, p_provider: call.provider, p_model: usage.model,
    p_prompt_version: call.promptVersion, p_outcome: call.outcome, p_input: usage.input, p_cached: usage.cached,
    p_output: usage.output, p_cost_micros: usage.costMicros, p_ms: Date.now() - call.started,
  });
  if (error) console.error("ai call not recorded", error.code);
}

export const recordVoice = (purpose: "hear" | "say", provider: string, cost: { model: string; costMicros: number }, started: number) =>
  recordAiCall({ message: null, purpose, provider, promptVersion: "none", outcome: "ok", started, usage: { ...cost, input: 0, cached: 0, output: 0 } });
