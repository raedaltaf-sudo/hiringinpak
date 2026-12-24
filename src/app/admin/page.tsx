import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TaskPage } from "@/components/site";
import { signOut } from "@/app/account/actions";
import { requireAdmin } from "@/server/admin";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage() {
  const { supabase } = await requireAdmin();
  const t = await getTranslations("admin");
  const common = await getTranslations("common");
  const { data, error } = await supabase.rpc("admin_overview").single<{ candidates: number; employers: number; companies_waiting: number }>();
  if (error) throw new Error("Could not load the overview");
  const rows = [[t("candidates"), data.candidates], [t("employers"), data.employers], [t("waiting"), data.companies_waiting]] as const;
  return (
    <TaskPage title={t("title")} action={<form action={signOut}><button className="link min-h-11">{common("signOut")}</button></form>}>
      <dl className="mt-6 divide-y divide-line border-y border-line">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-6 py-3">
            <dt>{label}</dt>
            <dd className="text-xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </TaskPage>
  );
}
