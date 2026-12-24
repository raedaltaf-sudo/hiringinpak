import { redirect } from "next/navigation";
import { getMessages, getTranslations } from "next-intl/server";
import { TaskPage } from "@/components/site";
import type en from "@/messages/en.json";
import { requireListedAdmin } from "@/server/admin";
import { VerifyForm } from "./verify-form";

export default async function VerifyPage() {
  const { supabase, verified } = await requireListedAdmin();
  if (verified) redirect("/admin");
  const { data } = await supabase.auth.mfa.listFactors();
  const t = await getTranslations("admin");
  const text = ((await getMessages()) as unknown as typeof en).admin;
  return (
    <TaskPage title={t("verifyTitle")}>
      <VerifyForm enrolled={Boolean(data?.totp.length)} text={text} />
    </TaskPage>
  );
}
