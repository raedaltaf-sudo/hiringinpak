import { withBrand } from "@/i18n/request";
import messages from "@/messages/en.json";
import { voice } from "@/providers/voice";
import { clientIp, withinLimit } from "@/server/rate-limit";
import { recordVoice, withinDailySpend } from "@/server/spend";

let ready: Promise<{ audio: Uint8Array<ArrayBuffer>; type: string }> | null = null;

/** Sana's first words. Always the same, so they are made once and need no account: nothing personal is involved. */
export async function GET() {
  const provider = voice();
  if (!provider) return new Response(null, { status: 404 });
  if (!ready) {
    if (!(await withinLimit("greeting:ip", await clientIp())) || !(await withinDailySpend())) return new Response(null, { status: 429 });
    ready ??= (async () => {
      const started = Date.now();
      const { audio, type, ...cost } = await provider.say(withBrand(messages.talk.greeting));
      await recordVoice("say", provider.name, cost, started);
      return { audio: new Uint8Array(await new Response(audio).arrayBuffer()), type };
    })();
    ready.catch(() => { ready = null; });
  }
  try {
    const { audio, type } = await ready;
    return new Response(audio, { headers: { "Content-Type": type, "Cache-Control": "public, max-age=3600" } });
  } catch (error) {
    console.error("greeting failed", (error as Error).message);
    return new Response(null, { status: 502 });
  }
}
