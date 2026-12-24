import type { VoiceProvider } from "./index";

/** A short tone, so tests can hear that something was played. */
function tone(seconds: number) {
  const rate = 8000;
  const samples = Math.round(rate * seconds);
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + samples * 2, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(4000 * Math.sin((i / rate) * 2 * Math.PI * 330)), 44 + i * 2);
  return new Uint8Array(wav);
}

/** Hears the same sentence whatever is said. It proves the call works, and nothing about how well speech is understood. */
export const fakeVoice: VoiceProvider = {
  name: "fake",
  async hear(audio) {
    return { text: audio.byteLength > 500 ? "I built the booking system. My Emirates ID is 784-1991-1234567-1" : "", model: "fake", costMicros: 0 };
  },
  async say(text) {
    return { audio: tone(Math.min(0.2 + text.length / 200, 0.6)), type: "audio/wav", model: "fake", costMicros: 0 };
  },
};
