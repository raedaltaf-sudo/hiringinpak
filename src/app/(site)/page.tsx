import Link from "next/link";
import { useTranslations } from "next-intl";
import { ExampleConversation } from "@/components/example-conversation";
import { SiteFooter, SiteHeader } from "@/components/site";

export default function Home() {
  const t = useTranslations("home");
  return (
    <>
      <SiteHeader other="employers" />
      <main id="main">
        <div className="wrap grid items-center gap-10 pt-8 pb-16 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pt-14 lg:pb-24">
          <div>
            <h1 className="text-[2.5rem] font-extrabold sm:text-6xl">{t("title")}</h1>
            <p className="mt-5 max-w-prose text-lg">{t("intro")}</p>
            <Link href="/sign-in?as=candidate" className="btn mt-7">{t("cta")}</Link>
            <p className="mt-3 max-w-prose text-soft">{t("status")}</p>
          </div>
          <ExampleConversation />
        </div>

        <section aria-labelledby="how" className="border-y border-line bg-white py-14 sm:py-20">
          <div className="wrap">
            <h2 id="how" className="text-3xl">{t("how.title")}</h2>
            <ol className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              {([1, 2, 3, 4] as const).map((n) => (
                <li key={n} className="border-t-2 border-ink pt-4">
                  <h3 className="text-xl">{n}. {t(`how.s${n}t`)}</h3>
                  <p className="mt-2">{t(`how.s${n}`)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-labelledby="sees" className="wrap py-14 sm:py-20">
          <h2 id="sees" className="text-3xl">{t("privacy.title")}</h2>
          <dl className="mt-6 divide-y divide-line border-y border-line">
            {(["before", "after", "never"] as const).map((key) => (
              <div key={key} className="grid gap-1 py-5 sm:grid-cols-[17rem_1fr] sm:gap-8">
                <dt className="font-bold">{t(`privacy.${key}`)}</dt>
                <dd className="max-w-prose">{t(`privacy.${key}Items`)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
