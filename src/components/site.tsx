import Link from "next/link";
import { useTranslations } from "next-intl";
import { brand } from "@/config/brand";

export function Wordmark() {
  return (
    <Link href="/" className="inline-flex min-h-11 items-center text-lg font-extrabold tracking-tight">
      <mark>{brand.product}</mark>
    </Link>
  );
}

const navLink = "inline-flex min-h-11 items-center";

/** `other` is the audience this page is not for. */
export function SiteHeader({ other }: { other: "employers" | "candidates" }) {
  const t = useTranslations("common");
  return (
    <header className="wrap flex flex-wrap items-center justify-between gap-x-6 py-3">
      <Wordmark />
      <nav aria-label={t("mainNav")} className="flex gap-x-5">
        {other === "employers"
          ? <Link href="/employers" className={`link ${navLink}`}>{t("forEmployers")}</Link>
          : <Link href="/" className={`link ${navLink}`}>{t("forCandidates")}</Link>}
        <Link href="/sign-in" className={`link ${navLink}`}>{t("signIn")}</Link>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  const t = useTranslations("common");
  return (
    <footer className="mt-auto border-t border-line">
      <div className="wrap flex flex-wrap items-center justify-between gap-x-10 gap-y-2 py-6">
        <p className="max-w-prose font-semibold">{t("neverPay")}</p>
        <nav aria-label={t("footerNav")}>
          <Link href="/privacy" className={`link ${navLink}`}>{t("privacy")}</Link>
        </nav>
      </div>
    </footer>
  );
}

/** Narrow page for one task: signing in, account, errors. */
export function TaskPage({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <>
      <header className="wrap flex items-center justify-between py-3"><Wordmark />{action}</header>
      <main id="main" className="wrap grow pt-8 pb-20 sm:pt-16">
        <div className="mx-auto max-w-md">
          <h1 className="text-3xl">{title}</h1>
          {children}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
