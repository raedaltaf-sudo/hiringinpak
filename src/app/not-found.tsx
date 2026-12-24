import Link from "next/link";
import { useTranslations } from "next-intl";
import { TaskPage } from "@/components/site";

export default function NotFound() {
  const t = useTranslations("errors");
  return (
    <TaskPage title={t("notFoundTitle")}>
      <p className="mt-3">{t("notFound")}</p>
      <Link href="/" className="btn mt-6">{t("home")}</Link>
    </TaskPage>
  );
}
