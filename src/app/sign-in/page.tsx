import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMessages, getTranslations } from "next-intl/server";
import { TaskPage } from "@/components/site";
import type en from "@/messages/en.json";
import { currentUser } from "@/server/session";
import { SignInForm } from "./sign-in-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("signIn"))("title") };
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<"as" | "next", string | string[] | undefined>> }) {
  const user = await currentUser();
  if (user && !user.is_anonymous) redirect("/account");
  const { as, next } = await searchParams;
  const side = as === "candidate" || as === "employer" ? as : undefined;
  const t = await getTranslations("signIn");
  const text = ((await getMessages()) as unknown as typeof en).signIn;
  return (
    <TaskPage title={user ? t("saveTitle") : t("title")}>
      <p className="mt-3">{t("intro")}</p>
      <SignInForm
        side={side}
        next={next === "talk" || next === "profile" ? next : undefined}
        text={{ ...text, email: side === "employer" ? text.workEmail : text.email }}
        notice={t.rich("privacy", { link: (words) => <Link href="/privacy" className="link">{words}</Link> })}
      />
    </TaskPage>
  );
}
