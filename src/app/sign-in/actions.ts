"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { clientIp, withinLimit } from "@/server/rate-limit";
import { asUser } from "@/server/supabase";

export type SignInState = {
  step: "email" | "code";
  email?: string;
  error?: "email" | "code" | "limit" | "service";
};

const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
const sideSchema = z.enum(["candidate", "employer"]);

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
      const { error } = await (await asUser()).auth.signInWithOtp({ email });
      if (error) return { step: "email", email, error: error.status === 429 ? "limit" : "service" };
    } catch {
      return { step: "email", email, error: "service" };
    }
    return { step: "code", email };
  }

  const token = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(token)) return { step: "code", email, error: "code" };
  try {
    if (!(await withinLimit("check-code:ip", await clientIp())) || !(await withinLimit("check-code:email", email))) {
      return { step: "code", email, error: "limit" };
    }
    const supabase = await asUser();
    const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    if (error) return { step: "code", email, error: (error.status ?? 500) >= 500 ? "service" : "code" };

    // Someone who arrived from a candidate or employer page has already told us which they are.
    // If this fails, the account page simply asks.
    const side = sideSchema.safeParse(form.get("as"));
    if (side.success) await supabase.rpc("choose_side", { p_side: side.data });
  } catch {
    return { step: "code", email, error: "service" };
  }
  redirect("/account");
}
