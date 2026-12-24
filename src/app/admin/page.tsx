import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { TaskPage } from "@/components/site";
import { signOut } from "@/app/account/actions";
import { requireAdmin } from "@/server/admin";
import { resolveRequest } from "./actions";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage() {
  const { supabase } = await requireAdmin();
  const t = await getTranslations("admin");
  const common = await getTranslations("common");
  const { data, error } = await supabase.rpc("admin_overview").single<{ candidates: number; employers: number; companies_waiting: number }>();
  if (error) throw new Error("Could not load the overview");
  const waiting = await supabase.rpc("admin_handoffs");
  if (waiting.error) throw new Error("Could not load the requests");
  const requests = waiting.data as { id: string; reason: string; email: string | null; created_at: string }[];
  const format = await getFormatter();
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
      <h2 className="mt-10 text-xl">{t("requests")}</h2>
      {requests.length === 0 && <p className="mt-2 text-soft">{t("noRequests")}</p>}
      <ul className="mt-2 divide-y divide-line">
        {requests.map((request) => (
          <li key={request.id} className="py-4">
            <p dir="auto" className="break-words whitespace-pre-wrap">{request.reason}</p>
            <p className="mt-1 text-sm break-words text-soft">{request.email || t("noEmail")} · {format.dateTime(new Date(request.created_at), { dateStyle: "medium", timeStyle: "short" })}</p>
            <form action={resolveRequest} className="mt-2">
              <button name="id" value={request.id} className="btn btn-quiet">{t("done")}</button>
            </form>
          </li>
        ))}
      </ul>
    </TaskPage>
  );
}
