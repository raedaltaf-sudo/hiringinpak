"use client";
import Link from "next/link";
import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type en from "@/messages/en.json";
import { Call } from "./call";
import { deliver, type Delivery, type Problem, type Unsent } from "./deliver";
import { browserCanCall, browserSound, deviceCanRecord, serviceSound, type Sound } from "./sound";

/** Change this when the notice changes, so we know which wording people agreed to. */
const NOTICE = "talk-2";
const STORE = "unsent-message";

type Message = { id: string; author: "candidate" | "agent"; body: string };
type State = {
  messages: Message[]; started: boolean; ready: boolean;
  /** Waiting for an answer. */
  pending: Unsent | null; reply: string; status: "idle" | "thinking" | "offline" | Problem;
};
type Action = Delivery | { type: "send"; message: Unsent };

function reduce(state: State, action: Action): State {
  switch (action.type) {
    case "send": return {
      ...state, pending: action.message, reply: "", status: "thinking",
      messages: state.messages.some((m) => m.id === action.message.id) ? state.messages : [...state.messages, { ...action.message, author: "candidate" }],
    };
    case "saved": return { ...state, started: true, reply: "", status: "thinking" };
    case "text": return { ...state, reply: state.reply + action.text };
    case "restart": return { ...state, reply: "", status: "thinking" };
    case "offline": return { ...state, reply: "", status: "offline" };
    case "problem": return { ...state, reply: "", status: action.problem };
    case "renamed": return {
      ...state, pending: state.pending && { ...state.pending, id: action.id },
      messages: state.messages.map((m) => (m.id === state.pending?.id ? { ...m, id: action.id } : m)),
    };
    case "done": return {
      ...state, started: true, ready: action.ready, pending: null, reply: "", status: "idle",
      messages: [...state.messages, { id: `reply-${state.pending?.id}`, author: "agent", body: action.reply }],
    };
  }
}

/** Waits, but no longer than it takes for the connection to come back. */
const pause = (ms: number) => new Promise<void>((resolve) => {
  const done = () => { clearTimeout(timer); window.removeEventListener("online", done); resolve(); };
  const timer = setTimeout(done, ms);
  window.addEventListener("online", done);
});

const store = {
  read(): Unsent | null { try { return JSON.parse(localStorage.getItem(STORE) ?? "null"); } catch { return null; } },
  write(message: Unsent | null) { try { if (message) localStorage.setItem(STORE, JSON.stringify(message)); else localStorage.removeItem(STORE); } catch { /* Private browsing. */ } },
};

export function Chat({ initial, started, ready, unsaved, voice, text, notice }: {
  initial: Message[]; started: boolean; ready: boolean; unsaved: boolean; voice: "service" | "browser"; text: typeof en.talk; notice: React.ReactNode;
}) {
  const [state, dispatch] = useReducer(reduce, { messages: initial, started, ready, pending: null, reply: "", status: "idle" });
  const [draft, setDraft] = useState("");
  const [cv, setCv] = useState<"idle" | "busy" | keyof typeof text.cvErrors>("idle");
  const [cvOpen, setCvOpen] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const agree = `${NOTICE}-${voice}`;
  const send = useCallback(async (message: Unsent, on?: (event: Delivery) => void) => {
    dispatch({ type: "send", message });
    for await (const event of deliver(message, agree, { fetch: (...args) => fetch(...args), pause, newId: () => crypto.randomUUID() })) {
      if (event.type === "saved" || event.type === "done") store.write(null);
      if (event.type === "renamed") store.write({ ...message, id: event.id });
      dispatch(event);
      on?.(event);
    }
  }, [agree]);

  const router = useRouter();
  const [call, setCall] = useState<{ sound: Sound; opening: string; greeting: boolean } | null>(null);
  // Null until the page is running, because only the browser knows.
  const canCall = useSyncExternalStore(() => () => {}, () => (voice === "service" ? deviceCanRecord() : browserCanCall()), () => null);
  const spoken = useRef<{ body: string; id: string } | null>(null);
  /** The same words sent again keep their id, so they are never answered twice. */
  const sendSpoken = useCallback((body: string, on: (event: Delivery) => void) => {
    if (spoken.current?.body !== body) spoken.current = { body, id: crypto.randomUUID() };
    const message = { ...spoken.current, call: true };
    store.write(message);
    return send(message, (event) => {
      if (event.type === "renamed") spoken.current = { body, id: event.id };
      if (event.type === "done") spoken.current = null;
      on(event);
    });
  }, [send]);
  function startCall() {
    const last = state.messages.findLast((m) => m.author === "agent");
    setCall({ sound: voice === "service" ? serviceSound() : browserSound(), opening: last?.body ?? text.greeting, greeting: !last });
  }

  // Carries on where the last visit stopped: a message that never left this device, or one still without an answer.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    const last = initial.at(-1);
    const unsent = last?.author === "candidate" ? last : store.read();
    if (unsent && !initial.some((m) => m.id === unsent.id && m !== last)) void send({ id: unsent.id, body: unsent.body });
    else store.write(null);
  }, [initial, send]);

  useEffect(() => { if (state.messages.length > 1) end.current?.scrollIntoView({ block: "end" }); }, [state.messages.length, state.reply, state.status, cvOpen]);

  function submit(body: string) {
    const message = { id: crypto.randomUUID(), body };
    // Kept on the device until the server has it.
    store.write(message);
    void send(message);
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.trim() || state.pending) return;
    submit(draft.trim());
    setDraft("");
    box.current?.focus();
  }

  async function addCv(file: File | undefined) {
    if (!file || state.pending) return;
    if (file.size > 5 * 1024 * 1024) return setCv("size");
    setCv("busy");
    try {
      const response = await fetch("/api/cv", { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
      if (!response.ok) {
        const { code } = await response.json().catch(() => ({}));
        return setCv(code in text.cvErrors ? code : "failed");
      }
      setCv("idle");
      submit(text.cvSent);
    } catch {
      setCv("failed");
    }
  }

  const { messages, pending, reply, status } = state;
  const said = messages.filter((m) => m.author === "candidate").length;
  const last = messages.at(-1);
  const problem = status !== "idle" && status !== "thinking" && status !== "offline" ? status : null;

  return (
    <main id="main" className="mx-auto flex w-full max-w-2xl grow flex-col px-5">
      <ol aria-label={text.log} className="flex grow flex-col gap-5 py-4">
        <Bubble who={text.agent} agent body={text.greeting} />
        {messages.map((m) => <Bubble key={m.id} who={m.author === "agent" ? text.agent : text.you} agent={m.author === "agent"} body={m.body} />)}
        {reply && <Bubble who={text.agent} agent body={reply} />}
      </ol>
      {/* Screen readers hear a finished answer once, not every word as it arrives. */}
      <p aria-live="polite" className="sr-only">{last?.author === "agent" && messages.length > initial.length ? `${text.agent}: ${last.body}` : ""}</p>
      <div role="status">
        {status === "thinking" && !reply && <p className="pb-4 text-soft">{text.thinking}</p>}
        {status === "offline" && <p className="mb-4 border-s-4 border-marker ps-3">{text.offline}</p>}
        {problem && (
          <div className="mb-4 border-s-4 border-madder ps-3">
            <p>{text[problem]}</p>
            {problem === "stale" && <button className="link min-h-11" onClick={() => location.reload()}>{text.reload}</button>}
            {pending && (problem === "failed" || problem === "limit" || problem === "full") && <button className="link min-h-11" onClick={() => send(pending)}>{text.retry}</button>}
          </div>
        )}
        {state.ready && !pending && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-panel bg-white p-4 ring-1 ring-line">
            <p className="font-semibold">{text.ready}</p>
            <Link href="/profile" className="btn">{text.readyLink}</Link>
          </div>
        )}
      </div>

      {call && (
        <Call
          {...call} agree={agree} ready={state.ready} text={text} send={sendSpoken}
          onEnd={(review) => { setCall(null); if (review) router.push("/profile"); }}
        />
      )}
      {!state.started && !pending && (
        <section className="mb-5 rounded-panel bg-white p-5 ring-1 ring-line">
          <button className="btn w-full text-lg" disabled={!canCall} onClick={startCall}>{text.call.agreeStart}</button>
          {canCall === false && <p className="mt-2">{text.call.cannot}</p>}
          <p className="mt-3 text-sm text-soft">{notice}</p>
        </section>
      )}

      <div className="sticky bottom-0 -mx-5 border-t border-line bg-paper px-5 pt-3 pb-4">
        {unsaved && said >= 3 && !state.ready && (
          <p className="mb-3 text-sm">{text.saveHelp} <Link href="/sign-in?next=talk" className="link">{text.save}</Link></p>
        )}
        <form onSubmit={onSubmit}>
          <label htmlFor="message" className="sr-only">{text.message}</label>
          <textarea
            id="message" ref={box} rows={2} maxLength={4000} dir="auto" value={draft} placeholder={state.started ? text.message : text.call.orType}
            className="field field-sizing-content max-h-40 resize-none placeholder:text-soft"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              const keyboard = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
              if (keyboard && event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) onSubmit(event);
            }}
          />
          {cvOpen && cv !== "busy" && <p id="cv-help" className="mt-2 text-sm text-soft">{text.cvHelp}</p>}
          <div className="mt-2 flex flex-row-reverse items-center justify-between gap-4">
            <button className="btn" disabled={!draft.trim() || Boolean(pending) || cv === "busy"}>{state.started ? text.send : text.agreeSend}</button>
            {state.started && canCall && <button type="button" className="btn btn-quiet" disabled={Boolean(pending) || cv === "busy"} onClick={startCall}>{text.call.start}</button>}
            {state.started && <CvButton text={text} busy={cv === "busy"} disabled={Boolean(pending)} open={cvOpen} onOpen={setCvOpen} onFile={addCv} />}
          </div>
          <div role="alert">{cv !== "idle" && cv !== "busy" && <p className="mt-2 border-s-4 border-madder ps-3 text-madder">{text.cvErrors[cv]}</p>}</div>
        </form>
      </div>
      <div ref={end} />
    </main>
  );
}

function Bubble({ who, agent, body }: { who: string; agent?: boolean; body: string }) {
  return (
    <li className={agent ? "max-w-[92%]" : "max-w-[85%] self-end rounded-2xl rounded-ee-sm bg-white px-4 py-2.5 ring-1 ring-line"}>
      <span className={agent ? "block text-sm font-semibold text-indigo" : "sr-only"}>{who}</span>
      <p dir="auto" className="break-words whitespace-pre-wrap">{body}</p>
    </li>
  );
}

function CvButton({ text, busy, disabled, open, onOpen, onFile }: {
  text: typeof en.talk; busy: boolean; disabled: boolean; open: boolean; onOpen(open: boolean): void; onFile(file?: File): void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="min-w-0">
      <button
        type="button" className="link min-h-11 text-start" disabled={busy || disabled} aria-describedby={open ? "cv-help" : undefined}
        // The first press explains what happens to the file. The second opens the file picker.
        onClick={() => (open ? input.current?.click() : onOpen(true))}
      >{busy ? text.cvBusy : open ? text.cvChoose : text.cv}</button>
      <input
        ref={input} type="file" hidden aria-label={text.cv} accept=".pdf,.docx,image/jpeg,image/png,image/webp"
        onChange={(event) => { onFile(event.target.files?.[0]); event.target.value = ""; onOpen(false); }}
      />
    </div>
  );
}
