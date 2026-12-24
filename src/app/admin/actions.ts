"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/server/admin";

export async function resolveRequest(form: FormData) {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("admin_resolve_handoff", { p_id: z.uuid().parse(form.get("id")) });
  if (error) throw new Error("Could not update the request");
  revalidatePath("/admin");
}
