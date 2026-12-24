import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { env } from "@/config/env";
import { SiteFooter, SiteHeader } from "@/components/site";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("privacyPage"))("title") };
}

export default function Privacy() {
  const t = useTranslations("privacyPage");
  return (
    <>
      <SiteHeader other="employers" />
      <main id="main" className="wrap pt-8 pb-20">
        <div className="flex max-w-prose flex-col gap-3 [&_h2]:mt-6 [&_h2]:text-xl">
          <h1 className="text-4xl">{t("title")}</h1>
          <p className="text-soft">{t("draft")}</p>
          <h2>{t("nowTitle")}</h2>
          <ul className="flex list-disc flex-col gap-1 ps-5">
            {([1, 2, 3, 4, 5] as const).map((n) => <li key={n}>{t(`now${n}`)}</li>)}
          </ul>
          {(["ai", "not", "sharing", "keep", "delete", "cookies", "later"] as const).map((key) => (
            <section key={key}>
              <h2>{t(`${key}Title`)}</h2>
              <p className="mt-3">{t(key)}</p>
            </section>
          ))}
          <h2>{t("voiceTitle")}</h2>
          <p>{t(env().VOICE_PROVIDER === "browser" ? "voiceBrowser" : "voiceService")}</p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
