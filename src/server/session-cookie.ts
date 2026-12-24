import { isLocalUrl } from "@/config/env";

/** Browser code never needs the session, so scripts cannot read it. */
export const sessionCookie = {
  httpOnly: true,
  sameSite: "lax",
  secure: !isLocalUrl(process.env.SUPABASE_URL),
  path: "/",
} as const;
