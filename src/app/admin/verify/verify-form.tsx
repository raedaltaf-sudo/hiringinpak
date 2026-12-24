"use client";
import { useActionState } from "react";
import { CodeField, FormError, SubmitButton } from "@/components/form";
import { verifyAdmin } from "./actions";

type Text = Record<"enrolIntro" | "enrolStart" | "key" | "qrAlt" | "verifyIntro" | "code" | "continue" | "wrong" | "limit" | "failed", string>;

export function VerifyForm({ enrolled, text }: { enrolled: boolean; text: Text }) {
  const [state, action] = useActionState(verifyAdmin, {});
  const error = state.error && text[state.error];

  if (!enrolled && !state.setup) {
    return (
      <form action={action} className="mt-3">
        <input type="hidden" name="intent" value="setup" />
        <p>{text.enrolIntro}</p>
        <FormError message={error} />
        <div className="mt-5"><SubmitButton label={text.enrolStart} busy="…" /></div>
      </form>
    );
  }
  return (
    <form action={action} className="mt-3">
      {state.setup ? (
        <>
          <p>{text.enrolIntro}</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- generated image, nothing to optimise */}
          <img src={state.setup.qr} alt={text.qrAlt} width={200} height={200} className="mt-4 rounded-control bg-white p-2" />
          <p className="mt-3 font-semibold">{text.key}</p>
          <code className="break-all">{state.setup.key}</code>
        </>
      ) : <p>{text.verifyIntro}</p>}
      <div className="mt-5"><CodeField label={text.code} invalid={Boolean(error)} describedBy="error" /></div>
      <FormError id="error" message={error} />
      <div className="mt-4"><SubmitButton label={text.continue} busy="…" /></div>
    </form>
  );
}
