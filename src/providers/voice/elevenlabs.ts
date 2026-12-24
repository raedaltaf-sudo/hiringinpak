import "server-only";
import { env } from "@/config/env";
import type { VoiceProvider } from "./index";

const api = "https://api.elevenlabs.io/v1";

async function post(path: string, body: BodyInit, headers: Record<string, string> = {}) {
  const response = await fetch(`${api}/${path}`, {
    method: "POST", body, headers: { ...headers, "xi-api-key": env().ELEVENLABS_API_KEY }, signal: AbortSignal.timeout(30_000),
  });
  // Their error text can repeat what was said, so only the status is kept.
  if (!response.ok) throw new Error(`Voice service answered ${response.status}`);
  return response;
}

export const elevenLabs: VoiceProvider = {
  name: "elevenlabs",
  async hear(audio, type) {
    const { VOICE_HEAR_MODEL: model, VOICE_HEAR_PRICE: price } = env();
    const form = new FormData();
    form.set("model_id", model);
    form.set("file", new Blob([audio], { type }), "speech");
    form.set("tag_audio_events", "false");
    form.set("timestamps_granularity", "none");
    // Our salary check compares digits.
    if (model.startsWith("scribe_v3")) form.set("numbers_format", "digits");
    const result = (await (await post("speech-to-text", form)).json()) as { text?: string; audio_duration_secs?: number };
    // Without a length, assume a full minute and a half so the daily limit is never too generous.
    return { text: result.text?.trim() ?? "", model, costMicros: Math.ceil(((result.audio_duration_secs ?? 90) / 3600) * price * 1e6) };
  },
  async say(text) {
    const { VOICE_SAY_MODEL: model, VOICE_SAY_PRICE: price, VOICE_ID } = env();
    const response = await post(`text-to-speech/${VOICE_ID}/stream?output_format=mp3_44100_64`, JSON.stringify({ text, model_id: model }), { "Content-Type": "application/json" });
    return { audio: response.body!, type: "audio/mpeg", model, costMicros: Math.ceil(text.length * price * 1000) };
  },
};
