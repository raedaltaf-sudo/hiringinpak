"use server";
import { redirect } from "next/navigation";
import { requireListedAdmin } from "@/server/admin";
import { withinLimit } from "@/server/rate-limit";

export type VerifyState = {
  /** Present while setting up an authenticator app for the first time. */
  setup?: { factorId: string; qr: string; key: string };
  error?: "wrong" | "limit" | "failed";
};

export async function verifyAdmin(previous: VerifyState, form: FormData): Promise<VerifyState> {
  const { user, supabase } = await requireListedAdmin();
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) return { ...previous, error: "failed" };
  const active = factors.totp[0];

  if (form.get("intent") === "setup") {
    if (active) return {};
    // Clear any set-up that was started and never finished.
    for (const factor of factors.all) await supabase.auth.mfa.unenroll({ factorId: factor.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp" });
    if (error) return { error: "failed" };
    return { setup: { factorId: data.id, qr: data.totp.qr_code, key: data.totp.secret } };
  }

  if (!(await withinLimit("admin-code:user", user.id))) return { ...previous, error: "limit" };
  const factorId = active?.id ?? factors.all[0]?.id;
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!factorId || !/^\d{6}$/.test(code)) return { ...previous, error: "wrong" };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { ...previous, error: "wrong" };
  redirect("/admin");
}
