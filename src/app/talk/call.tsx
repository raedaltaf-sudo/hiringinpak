"use client";
import { useEffect, useRef, useState } from "react";
import { takeSentences } from "@/domain/speech";
import type en from "@/messages/en.json";
import type { Delivery } from "./deliver";
import type { Sound } from "./sound";

type Phase = "connecting" | "speaking" | "listening" | "hearing" | "thinking" | "offline" | "blocked" | "failed" | "limit" | "full" | "employer" | "stale";

/**
 * A call with the agent: she speaks, listens until the person pauses, answers, and so on.
 * Every turn is an ordinary message, so the conversation carries on in writing afterwards.
 */
export function Call({ sound, opening, greeting, agree, ready, text, send, onEnd }: {
  sound: Sound; opening: string; greeting: boolean; agree: string; ready: boolean; text: typeof en.talk;
  /** Sends one message and reports what happens. Resolves when it is answered or has failed. */
  send(body: string, on: (event: Delivery) => void): Promise<void>;
  onEnd(review: boolean): void;
}) {
  const [phase, setPhase] = useState<Phase>("connecting");
  const [hers, setHers] = useState(opening);
  const [theirs, setTheirs] = useState("");
  const [seconds, setSeconds] = useState(0);
  const ring = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDialogElement>(null);
  const again = useRef<(() => void) | null>(null);

  useEffect(() => {
    let live = true;
    const show = (next: Phase) => { if (live) setPhase(next); };
    const speak = async () => { show("speaking"); await sound.silent(); };

    (async () => {
      try { await sound.ready; } catch { return show("blocked"); }
      if (!live) return;
      sound.say(opening, greeting);
      await speak();
      while (live) {
        show("listening");
        let stuck = false;
        const said = await sound.listen({
          agree, partial: (words) => live && setTheirs(words), heard: () => show("hearing"),
          level: (loudness) => ring.current?.style.setProperty("--level", String(Math.min(loudness * 6, 1))),
          trouble: (kind) => { stuck = kind !== "offline"; show(kind); },
        });
        if (!live || (!said && stuck)) return;
        if (!said) continue;
        setTheirs(said);
        show("thinking");

        for (let answered = false; live && !answered;) {
          let written = "";
          let unsaid = "";
          let problem: Phase | null = null;
          const speakNew = (finished: boolean) => {
            const { sentences, rest } = takeSentences(unsaid, finished);
            unsaid = rest;
            for (const one of sentences) sound.say(one);
            if (sentences.length) show("speaking");
          };
          const isLast = await new Promise<boolean>((resolve) => {
            void send(said, (event) => {
              if (!live) return;
              if (event.type === "text") {
                written += event.text;
                unsaid += event.text;
                setHers(written);
                speakNew(false);
              } else if (event.type === "restart" || event.type === "offline") {
                sound.hush();
                written = unsaid = "";
                show(event.type === "offline" ? "offline" : "thinking");
              } else if (event.type === "done") {
                // The saved answer can arrive without having been streamed.
                if (!written) { unsaid = event.reply; setHers(event.reply); }
                speakNew(true);
                resolve(true);
              } else if (event.type === "problem") {
                problem = event.problem;
                resolve(false);
              }
            }).then(() => resolve(false));
          });
          if (!live) return;
          answered = isLast;
          if (!answered) {
            show(problem ?? "failed");
            await new Promise<void>((resolve) => { again.current = resolve; });
            show("thinking");
          }
        }
        await speak();
      }
    })();

    // Keeps the screen on. Phones cut the microphone when they lock.
    let lock: { release(): Promise<void> } | null = null;
    const hold = () => { if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").then((one) => { if (live) lock = one; else void one.release(); }).catch(() => {}); };
    hold();
    document.addEventListener("visibilitychange", hold);
    const clock = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => {
      live = false;
      clearInterval(clock);
      document.removeEventListener("visibilitychange", hold);
      void lock?.release().catch(() => {});
      sound.close();
    };
    // A call is one long run. The caller mounts a new one for each call.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const dialog = box.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const words = text.call;
  const broken = phase === "blocked" || phase === "limit" || phase === "full" || phase === "employer" || phase === "stale";
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <dialog
      ref={box} aria-label={words.title} onCancel={(event) => { event.preventDefault(); onEnd(false); }}
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-indigo-deep text-white [&_:focus-visible]:outline-marker"
    >
      <div className="mx-auto flex min-h-full max-w-xl flex-col px-5 pt-5 pb-6">
        <div className="flex items-baseline justify-between">
          <p className="text-lg font-bold">{text.agent}</p>
          <p className="tabular-nums" aria-hidden>{time}</p>
        </div>

        <div className="grid grow place-items-center py-6">
          <div ref={ring} data-phase={phase} className="call-ring" aria-hidden><span>{text.agent[0]}</span></div>
        </div>

        <p role="status" className="text-center font-semibold">{words.phases[phase]}</p>
        <div className="mt-4 min-h-36">
          <p dir="auto" className="text-lg break-words whitespace-pre-wrap">{hers}</p>
          {theirs && <p dir="auto" className="mt-3 break-words"><span className="sr-only">{text.you}: </span><mark className="text-ink">{theirs}</mark></p>}
        </div>

        {ready && (
          <button className="btn mt-4 w-full bg-marker text-ink hover:bg-white" onClick={() => onEnd(true)}>{text.readyLink}</button>
        )}
        <div className="mt-5 grid grid-cols-2 gap-3">
          {phase === "failed"
            ? <button className="btn btn-quiet" onClick={() => { if (again.current) { again.current(); again.current = null; } }}>{text.retry}</button>
            : phase === "speaking"
              ? <button className="btn btn-quiet" onClick={() => sound.hush()}>{words.interrupt}</button>
              : <button className="btn btn-quiet disabled:opacity-60" disabled={phase !== "listening"} onClick={() => sound.finish()}>{words.finish}</button>}
          <button className="btn btn-danger" onClick={() => onEnd(false)}>{broken ? words.type : words.end}</button>
        </div>
      </div>
    </dialog>
  );
}
