import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { env } from "@/config/env";
import { sessionCookie } from "./session-cookie";

/** Acts as the signed-in person, so the database rules apply to everything it does. */
export async function asUser() {
  const store = await cookies();
  return createServerClient(env().SUPABASE_URL, env().SUPABASE_PUBLISHABLE_KEY, {
    cookieOptions: sessionCookie,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (items) => {
        try {
          for (const { name, value, options } of items) store.set(name, value, options);
        } catch {
          // Pages cannot set cookies. src/proxy.ts refreshes the session instead.
        }
      },
    },
  });
}

/**
 * Bypasses the database rules. Only for rate limits, AI costs, saving the agent's replies,
 * moving a conversation to a proven email, and deleting a login.
 * Its database rights are limited to exactly that.
 */
export function asServer() {
  return createClient(env().SUPABASE_URL, env().SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
