"use client";
import { useActionState } from "react";
import { FormError, SubmitButton } from "@/components/form";
import type { Result } from "./actions";

type Text = Record<NonNullable<Result["error"]> | "saved", string>;

/** A form that says whether it worked. Its fields are written by the page. */
export function EditForm({ action, text, label, busy, button = "btn btn-quiet", children, className }: {
  action: (previous: Result, form: FormData) => Promise<Result>;
  text: Text; label: string; busy: string; button?: string; children: React.ReactNode; className?: string;
}) {
  const [state, submit] = useActionState(action, {});
  return (
    <form action={submit} className={className}>
      {children}
      <FormError message={state.error && text[state.error]} />
      <div className="mt-3 flex items-center gap-4">
        <SubmitButton label={label} busy={busy} className={button} />
        <span role="status">{state.saved && text.saved}</span>
      </div>
    </form>
  );
}
