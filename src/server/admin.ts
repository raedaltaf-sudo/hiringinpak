import "server-only";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "./session";
import { asUser } from "./supabase";

/** Anyone not listed as an admin gets "page not found". */
export async function requireListedAdmin() {
  const user = await requireUser();
  const supabase = await asUser();
  const { data, error } = await supabase.rpc("am_i_listed_as_admin");
  if (error) throw new Error("Could not check admin access");
  if (!data) notFound();
  const { data: token } = await supabase.auth.getClaims();
  return { user, supabase, verified: token?.claims.aal === "aal2" };
}

/** The database checks two-factor sign-in again on every admin function. */
export async function requireAdmin() {
  const admin = await requireListedAdmin();
  if (!admin.verified) redirect("/admin/verify");
  return admin;
}
