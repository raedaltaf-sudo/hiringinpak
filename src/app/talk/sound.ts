import { TurnDetector } from "@/domain/speech";

/** What a call needs from the device. Either our voice service or the browser's own speech provides it. */
export interface Sound {
  /** Resolves once the microphone is allowed. Rejects if it is not. */
  ready: Promise<void>;
  /** Waits for one turn of speech. Null if the call ended. */
  listen(on: Listening): Promise<string | null>;
  /** Ends their turn now, without waiting for a pause. */
  finish(): void;
  /** Adds a sentence to what is being said. "greeting" plays the prepared opening. */
  say(text: string, greeting?: boolean): void;
  /** Resolves when everything has been said. */
  silent(): Promise<void>;
  hush(): void;
  close(): void;
}
export type Listening = {
  agree: string;
  level(loudness: number): void;
  /** Words so far, if the device shows them while listening. */
  partial(text: string): void;
  /** The turn is over and is being turned into words. */
  heard(): void;
  trouble(kind: "offline" | "limit" | "full" | "employer" | "failed"): void;
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Uses our server, which passes the sound to the voice service. */
export function serviceSound(): Sound {
  // Made during the tap that starts the call. Phones refuse sound otherwise.
  const context = new AudioContext();
  void context.resume();
  let stream: MediaStream | null = null;
  let closed = false;
  let end: (() => void) | null = null;

  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session) session.type = "play-and-record"; // Keeps iPhones on the loudspeaker while the microphone is open.
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  const ready = (async () => {
    const opened = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (closed) return opened.getTracks().forEach((track) => track.stop());
    stream = opened;
    context.createMediaStreamSource(opened).connect(analyser);
  })();
  ready.catch(() => {});

  /** Records until their turn ends. Starts again after a long silence, so silence is never sent. */
  async function record(on: Listening): Promise<Blob | null> {
    const type = ["audio/webm;codecs=opus", "audio/mp4"].find((one) => MediaRecorder.isTypeSupported(one));
    const samples = new Float32Array(analyser.fftSize);
    while (!closed) {
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream!, { mimeType: type, audioBitsPerSecond: 48_000 });
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
      recorder.start(250);
      const detector = new TurnDetector();
      let done = false;
      let asked = false;
      end = () => { done = true; asked = true; };
      const started = performance.now();
      let last = started;
      while (!done && !closed) {
        await wait(50);
        analyser.getFloatTimeDomainData(samples);
        const loudness = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
        const now = performance.now();
        on.level(loudness);
        done ||= detector.add(loudness, now - last) || now - started > (detector.talking ? 120_000 : 15_000);
        last = now;
      }
      if (recorder.state !== "inactive") recorder.stop();
      await stopped;
      end = null;
      if (!closed && (detector.talking || asked)) return new Blob(chunks, { type: type?.split(";")[0] });
    }
    return null;
  }

  async function listen(on: Listening): Promise<string | null> {
    await context.resume();
    for (;;) {
      const sound = await record(on);
      if (!sound) return null;
      on.level(0);
      on.heard();
      for (let attempt = 0; !closed; attempt++) {
        try {
          const response = await fetch("/api/voice/listen", { method: "POST", headers: { "Content-Type": sound.type, "X-Agree": on.agree }, body: sound });
          const body = (await response.json().catch(() => ({}))) as { text?: string; code?: "limit" | "full" | "employer" };
          if (response.ok && body.text) return body.text;
          if (response.ok) break; // Nothing understood, so keep listening.
          if (body.code === "limit" || body.code === "full" || body.code === "employer") { on.trouble(body.code); return null; }
          if (attempt >= 1) { on.trouble("failed"); break; }
        } catch {
          on.trouble("offline");
        }
        await wait(Math.min(1000 * 2 ** attempt, 8000));
        on.heard();
      }
      if (closed) return null;
    }
  }

  // Sentences are fetched at once and played in order.
  let queue: Promise<void> = Promise.resolve();
  let speaking = 0;
  let source: AudioBufferSourceNode | null = null;
  function say(text: string, greeting = false) {
    const mine = speaking;
    const loaded = (async () => {
      const response = greeting ? await fetch("/api/voice/greeting") : await fetch("/api/voice/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: text.slice(0, 600) }) });
      return response.ok ? context.decodeAudioData(await response.arrayBuffer()) : null;
    })().catch(() => null);
    queue = queue.then(async () => {
      const sound = await loaded;
      // Without sound the words are still on the screen, so give time to read them.
      if (!sound) return mine === speaking && !closed ? wait(Math.min(text.length * 45, 6000)) : undefined;
      if (mine !== speaking || closed) return;
      await context.resume();
      await new Promise<void>((resolve) => {
        source = context.createBufferSource();
        source.buffer = sound;
        source.connect(context.destination);
        source.onended = () => resolve();
        source.start();
      });
    });
  }
  const hush = () => { speaking++; try { source?.stop(); } catch { /* It had already finished. */ } };

  return {
    ready, listen, say, hush, finish: () => end?.(), silent: () => queue,
    close() { closed = true; hush(); stream?.getTracks().forEach((track) => track.stop()); void context.close(); },
  };
}

type Recognition = EventTarget & {
  lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: ((event: { error: string }) => void) | null;
};
const recognition = () => {
  const all = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return all.SpeechRecognition ?? all.webkitSpeechRecognition;
};
export const browserCanCall = () => Boolean(recognition() && "speechSynthesis" in window);
export const deviceCanRecord = () => Boolean("mediaDevices" in navigator && typeof MediaRecorder !== "undefined");

/** Uses the speech built into the phone or computer. Needs no key, and is less good at names and mixed languages. */
export function browserSound(): Sound {
  const Recogniser = recognition()!;
  let closed = false;
  let end: (() => void) | null = null;
  let current: Recognition | null = null;
  speechSynthesis.cancel();
  // Phones allow speech only if the first words come straight from a tap.
  speechSynthesis.speak(new SpeechSynthesisUtterance(""));

  function listen(on: Listening): Promise<string | null> {
    return new Promise((resolve) => {
      let settled = "";
      let guess = "";
      let last = performance.now();
      let over = false;
      const text = () => `${settled} ${guess}`.trim();
      const finish = () => {
        if (over) return;
        over = true;
        clearInterval(timer);
        end = null;
        current?.abort();
        on.level(0);
        if (!closed && text()) on.heard();
        resolve(closed ? null : text() || null);
      };
      end = () => { if (text() || closed) finish(); };
      const timer = setInterval(() => {
        if (closed) return finish();
        on.level(performance.now() - last < 400 ? 0.12 : 0.01);
        if (text() && performance.now() - last > 1600) finish();
      }, 100);
      const start = () => {
        if (over || closed) return finish();
        const one = new Recogniser();
        current = one;
        one.lang = navigator.language.startsWith("en") ? navigator.language : "en-US";
        one.interimResults = true;
        one.onresult = (event) => {
          last = performance.now();
          guess = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const words = event.results[i][0].transcript;
            if (event.results[i].isFinal) settled = `${settled} ${words}`.trim(); else guess += words;
          }
          on.partial(text());
        };
        one.onerror = ({ error }) => {
          if (error === "not-allowed" || error === "service-not-allowed" || error === "audio-capture") { on.trouble("failed"); closed = true; finish(); }
          else if (error === "network") on.trouble("offline");
        };
        // Browsers stop after a short pause. Carry on until the person has really finished.
        one.onend = () => { settled = text(); guess = ""; if (!over) setTimeout(start, 150); };
        try { one.start(); } catch { setTimeout(start, 300); }
      };
      start();
    });
  }

  let queue: Promise<void> = Promise.resolve();
  let speaking = 0;
  function say(text: string) {
    const mine = speaking;
    queue = queue.then(() => new Promise<void>((resolve) => {
      if (mine !== speaking || closed) return resolve();
      const words = new SpeechSynthesisUtterance(text);
      words.lang = /[\u0600-\u06ff]/.test(text) ? "ar" : /[\u0900-\u097f]/.test(text) ? "hi-IN" : "en-GB";
      const voices = speechSynthesis.getVoices().filter((one) => one.lang.replace("_", "-").startsWith(words.lang.slice(0, 2)));
      words.voice = voices.find((one) => /female|samantha|serena|kate|sonia|libby|aria|jenny|google uk english female/i.test(one.name)) ?? voices.find((one) => one.lang.startsWith(words.lang)) ?? null;
      // Some phones never say that they have finished.
      const limit = setTimeout(resolve, 3000 + text.length * 110);
      words.onend = words.onerror = () => { clearTimeout(limit); resolve(); };
      speechSynthesis.speak(words);
    }));
  }
  const hush = () => { speaking++; speechSynthesis.cancel(); };

  return {
    ready: Promise.resolve(), listen, say, hush, finish: () => end?.(), silent: () => queue,
    close() { closed = true; hush(); end?.(); current?.abort(); },
  };
}
