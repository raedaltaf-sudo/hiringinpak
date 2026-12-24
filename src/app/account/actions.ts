"use server";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/session";
import { asServer, asUser } from "@/server/supabase";

export async function chooseSide(form: FormData) {
  await requireUser();
  const side = form.get("side");
  if (side !== "candidate" && side !== "employer") redirect("/account");
  const { error } = await (await asUser()).rpc("choose_side", { p_side: side });
  if (error) throw new Error("Could not save the choice");
  redirect("/account");
}

export async function signOut() {
  await (await asUser()).auth.signOut({ scope: "local" });
  redirect("/");
}

export async function deleteAccount(_previous: { failed: boolean }, form: FormData): Promise<{ failed: boolean }> {
  const user = await requireUser();
  if (form.get("confirm") !== "on") return { failed: true };
  // The id comes from the checked session, never from the form.
  const { error } = await asServer().auth.admin.deleteUser(user.id);
  if (error) return { failed: true };
  await (await asUser()).auth.signOut({ scope: "local" });
  redirect("/");
}
