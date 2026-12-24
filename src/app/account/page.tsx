import type { Metadata } from "next";
import Link from "next/link";
import { getMessages, getTranslations } from "next-intl/server";
import { TaskPage } from "@/components/site";
import type en from "@/messages/en.json";
import { currentSide, requireUser } from "@/server/session";
import { chooseSide, signOut } from "./actions";
import { DeleteForm } from "./delete-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("account"))("title") };
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ kept?: string }> }) {
  const { kept } = await searchParams;
  const user = await requireUser();
  const side = await currentSide();
  const t = await getTranslations("account");
  const common = await getTranslations("common");
  const talk = await getTranslations("talk");
  const text = ((await getMessages()) as unknown as typeof en).account;
  return (
    <TaskPage
      title={side ? t(`${side}Ready`) : t("choose")}
      action={!user.is_anonymous && <form action={signOut}><button className="link min-h-11">{common("signOut")}</button></form>}
    >
      {side ? (
        <>
          {kept === "older" && <p role="status" className="mt-4 border-s-4 border-marker ps-3">{t("olderKept")}</p>}
          <p className="mt-3">{t(`${side}Next`)}</p>
          {side === "candidate" && (
            <div className="mt-5 flex flex-col gap-3">
              <Link href="/talk" className="btn">{common("talk")}</Link>
              <Link href="/profile" className="btn btn-quiet">{common("profile")}</Link>
            </div>
          )}
        </>
      ) : (
        <form action={chooseSide} className="mt-3">
          <p id="choose-help">{t("chooseHelp")}</p>
          <div className="mt-5 flex flex-col gap-3">
            <button name="side" value="candidate" className="btn" aria-describedby="choose-help">{t("candidate")}</button>
            <button name="side" value="employer" className="btn btn-quiet" aria-describedby="choose-help">{t("employer")}</button>
          </div>
        </form>
      )}
      {user.is_anonymous
        ? <p className="mt-6">{t("notSaved")} <Link href="/sign-in" className="link">{talk("save")}</Link></p>
        : <p className="mt-6 break-words text-soft">{t("signedInAs", { email: user.email ?? "" })}</p>}
      <p className="mt-10 border-t border-line pt-4">
        {t("exportHelp")} <a href="/account/export" download className="link">{t("exportTitle")}</a>
      </p>
      <DeleteForm text={text} />
    </TaskPage>
  );
}
