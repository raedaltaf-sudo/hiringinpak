import "server-only";
import { env } from "@/config/env";
import { elevenLabs } from "./elevenlabs";
import { fakeVoice } from "./fake";

export interface VoiceProvider {
  name: string;
  /** Turns a recording into words. The recording is not kept by us. */
  hear(audio: Uint8Array<ArrayBuffer>, type: string): Promise<{ text: string; model: string; costMicros: number }>;
  /** Reads words aloud. */
  say(text: string): Promise<{ audio: ReadableStream<Uint8Array> | Uint8Array<ArrayBuffer>; type: string; model: string; costMicros: number }>;
}

/** Null when the person's own browser does the listening and speaking. */
export function voice(): VoiceProvider | null {
  const { VOICE_PROVIDER } = env();
  return VOICE_PROVIDER === "elevenlabs" ? elevenLabs : VOICE_PROVIDER === "fake" ? fakeVoice : null;
}
