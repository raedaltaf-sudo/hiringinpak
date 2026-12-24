"use client";
import { useActionState } from "react";
import { CodeField, FormError, SubmitButton } from "@/components/form";
import { signIn, type SignInState } from "./actions";

type Text = Record<"email" | "send" | "sending" | "codeTitle" | "code" | "check" | "checking" | "again", string> & {
  errors: Record<NonNullable<SignInState["error"]>, string>;
  /** Contains {email}, filled in once it is known. */
  codeIntro: string;
};

export function SignInForm({ side, next, text, notice }: { side?: string; next?: string; text: Text; notice: React.ReactNode }) {
  const [state, action] = useActionState(signIn, { step: "email" });
  const error = state.error && text.errors[state.error];

  if (state.step === "code") {
    return (
      <>
        <div role="status" className="mt-6">
          <h2 className="text-xl">{text.codeTitle}</h2>
          <p className="mt-1 break-words">{text.codeIntro.replace("{email}", state.email ?? "")}</p>
        </div>
        <form action={action} className="mt-5">
          <input type="hidden" name="intent" value="check" />
          <input type="hidden" name="email" value={state.email} />
          <input type="hidden" name="as" value={side ?? ""} />
          <input type="hidden" name="next" value={next ?? ""} />
          <CodeField label={text.code} invalid={Boolean(error)} describedBy="error" />
          <FormError id="error" message={error} />
          <div className="mt-4"><SubmitButton label={text.check} busy={text.checking} /></div>
        </form>
        <form action={action} className="mt-3">
          <input type="hidden" name="intent" value="restart" />
          <input type="hidden" name="email" value={state.email} />
          <button className="link min-h-11">{text.again}</button>
        </form>
      </>
    );
  }

  return (
    <form action={action} className="mt-6" noValidate>
      <label htmlFor="email" className="block font-semibold">{text.email}</label>
      <input
        id="email" name="email" type="email" className="field mt-1.5" required autoComplete="email" dir="ltr"
        defaultValue={state.email} key={state.email} aria-invalid={Boolean(error)} aria-describedby="error"
      />
      <FormError id="error" message={error} />
      <p className="mt-4 text-soft">{notice}</p>
      <div className="mt-4"><SubmitButton label={text.send} busy={text.sending} /></div>
    </form>
  );
}
