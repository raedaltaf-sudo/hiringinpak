"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { moveConversation } from "@/server/adopt";
import { clientIp, withinLimit } from "@/server/rate-limit";
import { asUser } from "@/server/supabase";

export type SignInState = {
  step: "email" | "code";
  email?: string;
  error?: "email" | "code" | "limit" | "service";
};

const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
const sideSchema = z.enum(["candidate", "employer"]);
const nextSchema = z.enum(["talk", "profile"]).nullable().catch(null);

/** Someone who is already talking, but has not given an email yet. */
async function visitor(supabase: Awaited<ReturnType<typeof asUser>>) {
  const { data } = await supabase.auth.getUser();
  return data.user?.is_anonymous ? data.user : null;
}

/**
 * Adds the email to the visitor's conversation. If the email already has an account we send that
 * account a normal code and show the same screen, so nobody can find out who uses the product.
 */
async function sendCode(email: string) {
  const supabase = await asUser();
  if (await visitor(supabase)) {
    const { error } = await supabase.auth.updateUser({ email });
    if (error?.code !== "email_exists") return error;
  }
  return (await supabase.auth.signInWithOtp({ email })).error;
}

export async function signIn(previous: SignInState, form: FormData): Promise<SignInState> {
  const typed = String(form.get("email") ?? "");
  if (form.get("intent") === "restart") return { step: "email", email: typed };

  const parsed = emailSchema.safeParse(typed);
  if (!parsed.success) return { step: "email", email: typed.slice(0, 254), error: "email" };
  const email = parsed.data;

  if (form.get("intent") !== "check") {
    try {
      if (!(await withinLimit("send-code:ip", await clientIp())) || !(await withinLimit("send-code:email", email))) {
        return { step: "email", email, error: "limit" };
      }
      const error = await sendCode(email);
      if (error) return { step: "email", email, error: error.status === 429 ? "limit" : "service" };
    } catch {
      return { step: "email", email, error: "service" };
    }
    return { step: "code", email };
  }

  const token = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(token)) return { step: "code", email, error: "code" };
  const next = nextSchema.parse(form.get("next") || null);
  let destination = next ? `/${next}` : "/account";
  try {
    if (!(await withinLimit("check-code:ip", await clientIp())) || !(await withinLimit("check-code:email", email))) {
      return { step: "code", email, error: "limit" };
    }
    const supabase = await asUser();
    const talking = await visitor(supabase);
    let { error } = await supabase.auth.verifyOtp({ email, token, type: talking ? "email_change" : "email" });
    if (error && talking) {
      ({ error } = await supabase.auth.verifyOtp({ email, token, type: "email" }));
      const user = !error && (await supabase.auth.getUser()).data.user;
      if (user && user.id !== talking.id) {
        // Both sides are proven here: this browser holds the conversation, and the code proves the email.
        if (!(await moveConversation(talking.id, user.id))) destination = "/account?kept=older";
      }
    }
    if (error) return { step: "code", email, error: (error.status ?? 500) >= 500 ? "service" : "code" };

    // Someone who arrived from a candidate or employer page has already told us which they are.
    // If this fails, the account page simply asks.
    const side = sideSchema.safeParse(form.get("as"));
    if (side.success) await supabase.rpc("choose_side", { p_side: side.data });
  } catch {
    return { step: "code", email, error: "service" };
  }
  redirect(destination);
}
