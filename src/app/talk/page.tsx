import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMessages, getTranslations } from "next-intl/server";
import { env } from "@/config/env";
import { Wordmark } from "@/components/site";
import { loadConversation } from "@/data/candidate/conversation";
import type en from "@/messages/en.json";
import { currentSide, currentUser } from "@/server/session";
import { asUser } from "@/server/supabase";
import { Chat } from "./chat";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("talk"))("title") };
}

export default async function TalkPage() {
  const user = await currentUser();
  if (user && (await currentSide()) === "employer") redirect("/account");
  const conversation = user ? await loadConversation(await asUser()) : null;
  const t = await getTranslations("talk");
  const voice = env().VOICE_PROVIDER === "browser" ? "browser" : "service";
  const common = await getTranslations("common");
  const text = ((await getMessages()) as unknown as typeof en).talk;
  return (
    <>
      <header className="wrap flex flex-wrap items-center justify-between gap-x-5 py-2">
        <Wordmark />
        <nav aria-label={common("mainNav")} className="flex gap-x-5">
          {conversation && <Link href="/profile" className="link inline-flex min-h-11 items-center">{common("profile")}</Link>}
          {user
            ? <Link href="/account" className="link inline-flex min-h-11 items-center">{common("account")}</Link>
            : <Link href="/sign-in?as=candidate&next=talk" className="link inline-flex min-h-11 items-center">{common("signIn")}</Link>}
        </nav>
      </header>
      <h1 className="sr-only">{t("title")}</h1>
      <Chat
        key={conversation?.id ?? "new"}
        initial={conversation?.messages ?? []}
        started={Boolean(conversation)}
        ready={Boolean(conversation?.ready_at)}
        unsaved={!user || Boolean(user.is_anonymous)}
        voice={voice}
        text={text}
        notice={t.rich("notice", { listener: t(`listeners.${voice}`), link: (words) => <Link href="/privacy" className="link">{words}</Link> })}
      />
    </>
  );
}
