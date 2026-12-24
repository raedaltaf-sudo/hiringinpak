import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { getLocale, getTranslations } from "next-intl/server";
import { isLocalUrl } from "@/config/env";
import { directions, type Locale } from "@/i18n/locales";
import { OfflineSupport } from "@/components/offline-support";
import "./globals.css";

const font = localFont({ src: "./schibsted-grotesk.woff2", variable: "--font-schibsted", weight: "400 900", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  // Not for search engines until the product is open.
  return { title: t("title"), description: t("description"), robots: { index: false } };
}

export const viewport: Viewport = { themeColor: "#f4f6fa" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("common");
  return (
    <html lang={locale} dir={directions[locale]} className={font.variable}>
      <body className="flex min-h-dvh flex-col font-sans">
        <a href="#main" className="btn sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-10">
          {t("skip")}
        </a>
        {isLocalUrl(process.env.SUPABASE_URL) && (
          <p className="bg-ink px-5 py-1.5 text-center text-sm text-white">{t("localMode")}</p>
        )}
        {children}
        <OfflineSupport />
      </body>
    </html>
  );
}
