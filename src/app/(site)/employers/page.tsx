import type { Metadata } from "next";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { SiteFooter, SiteHeader } from "@/components/site";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("meta"))("employersTitle") };
}

export default function Employers() {
  const t = useTranslations("employers");
  return (
    <>
      <SiteHeader other="candidates" />
      <main id="main" className="wrap pt-8 pb-20 lg:pt-14">
        <h1 className="max-w-[16ch] text-[2.5rem] font-extrabold sm:text-6xl">{t("title")}</h1>
        <p className="mt-5 max-w-prose text-lg">{t("intro")}</p>
        <Link href="/sign-in?as=employer" className="btn mt-7">{t("cta")}</Link>
        <p className="mt-3 max-w-prose text-soft">{t("status")}</p>

        <section aria-labelledby="rules" className="mt-16">
          <h2 id="rules" className="text-3xl">{t("rulesTitle")}</h2>
          <dl className="mt-6 divide-y divide-line border-y border-line">
            {([1, 2, 3, 4] as const).map((n) => (
              <div key={n} className="grid gap-1 py-5 sm:grid-cols-[17rem_1fr] sm:gap-8">
                <dt className="font-bold">{t(`r${n}t`)}</dt>
                <dd className="max-w-prose">{t(`r${n}`)}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="time" className="mt-14">
          <h2 id="time" className="text-3xl">{t("timeTitle")}</h2>
          <p className="mt-3 max-w-prose">{t("time")}</p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
