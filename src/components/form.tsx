"use client";
import { useFormStatus } from "react-dom";

export function SubmitButton({ label, busy, className = "btn w-full" }: { label: string; busy: string; className?: string }) {
  const { pending } = useFormStatus();
  return <button className={className} disabled={pending}>{pending ? busy : label}</button>;
}

/** Announced by screen readers when it appears. */
export function FormError({ id, message }: { id?: string; message?: string }) {
  return (
    <div role="alert" id={id}>
      {message && <p className="mt-2 border-s-4 border-madder ps-3 font-semibold text-madder">{message}</p>}
    </div>
  );
}

export function CodeField({ label, invalid, describedBy }: { label: string; invalid: boolean; describedBy: string }) {
  return (
    <>
      <label htmlFor="code" className="block font-semibold">{label}</label>
      <input
        id="code" name="code" className="field mt-1.5 text-2xl tracking-[0.3em]" required autoFocus
        inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={9} dir="ltr"
        aria-invalid={invalid} aria-describedby={describedBy}
      />
    </>
  );
}
