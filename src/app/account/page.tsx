import type { Metadata } from "next";
import { getMessages, getTranslations } from "next-intl/server";
import { TaskPage } from "@/components/site";
import type en from "@/messages/en.json";
import { currentSide, requireUser } from "@/server/session";
import { chooseSide, signOut } from "./actions";
import { DeleteForm } from "./delete-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("account"))("title") };
}

export default async function AccountPage() {
  const user = await requireUser();
  const side = await currentSide();
  const t = await getTranslations("account");
  const common = await getTranslations("common");
  const text = ((await getMessages()) as unknown as typeof en).account;
  return (
    <TaskPage
      title={side ? t(`${side}Ready`) : t("choose")}
      action={<form action={signOut}><button className="link min-h-11">{common("signOut")}</button></form>}
    >
      {side ? (
        <p className="mt-3">{t(`${side}Next`)}</p>
      ) : (
        <form action={chooseSide} className="mt-3">
          <p id="choose-help">{t("chooseHelp")}</p>
          <div className="mt-5 flex flex-col gap-3">
            <button name="side" value="candidate" className="btn" aria-describedby="choose-help">{t("candidate")}</button>
            <button name="side" value="employer" className="btn btn-quiet" aria-describedby="choose-help">{t("employer")}</button>
          </div>
        </form>
      )}
      <p className="mt-6 break-words text-soft">{t("signedInAs", { email: user.email ?? "" })}</p>
      <DeleteForm text={text} />
    </TaskPage>
  );
}
