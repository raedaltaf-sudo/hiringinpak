"use client";
import { useActionState } from "react";
import { FormError, SubmitButton } from "@/components/form";
import { deleteAccount } from "./actions";

type Text = Record<"deleteTitle" | "deleteHelp" | "deleteConfirm" | "delete" | "deleting" | "deleteFailed", string>;

export function DeleteForm({ text }: { text: Text }) {
  const [state, action] = useActionState(deleteAccount, { failed: false });
  return (
    <details className="mt-14 border-t border-line pt-4">
      <summary className="link min-h-11 w-fit cursor-pointer py-2">{text.deleteTitle}</summary>
      <form action={action} className="mt-2">
        <p>{text.deleteHelp}</p>
        <label className="mt-3 flex min-h-11 items-center gap-3 font-semibold">
          <input type="checkbox" name="confirm" required className="size-5 accent-madder" />
          {text.deleteConfirm}
        </label>
        <FormError message={state.failed ? text.deleteFailed : undefined} />
        <div className="mt-3"><SubmitButton label={text.delete} busy={text.deleting} className="btn btn-danger" /></div>
      </form>
    </details>
  );
}
