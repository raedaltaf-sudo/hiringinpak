import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { env } from "@/config/env";
import { asServer } from "./supabase";

const HOUR = 3600;
// Mobile networks put many people behind one address, so those limits are generous.
const limits = {
  "send-code:email": [5, HOUR],
  "send-code:ip": [100, HOUR],
  "check-code:email": [10, HOUR / 4],
  "check-code:ip": [200, HOUR],
  "start:ip": [100, HOUR],
  "message:user": [120, HOUR],
  "cv:user": [10, HOUR],
  "hear:user": [240, HOUR],
  "say:user": [900, HOUR],
  "greeting:ip": [60, HOUR],
  "admin-code:user": [10, HOUR / 4],
} as const;

/** Stores only a keyed hash, never the email or address itself. */
export async function withinLimit(limit: keyof typeof limits, subject: string) {
  const [max, seconds] = limits[limit];
  const hash = createHmac("sha256", env().SUPABASE_SECRET_KEY).update(subject).digest("hex");
  const { data, error } = await asServer().rpc("hit_rate_limit", {
    p_key: `${limit}:${hash}`,
    p_max: max,
    p_window_seconds: seconds,
  });
  if (error) throw new Error("Rate limit check failed");
  return data as boolean;
}

/** The hosting platform sets this header. It must overwrite any value sent by the visitor. */
export async function clientIp() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
}
