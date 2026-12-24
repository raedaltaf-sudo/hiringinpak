import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMessages, getTranslations } from "next-intl/server";
import { arrangements, bases, currencies, kinds, type Preferences, shifts, visas } from "@/agents/sana/tools";
import { SiteFooter, Wordmark } from "@/components/site";
import { check } from "@/data/candidate/notebook";
import { type Item, loadProfile } from "@/data/candidate/profile";
import type en from "@/messages/en.json";
import { currentSide, requireUser } from "@/server/session";
import { asUser } from "@/server/supabase";
import { addItem, approve, changeBlocks, removeNote, saveAbout, saveItem, savePreferences, startChanges } from "./actions";
import { EditForm } from "./edit-form";

type Text = typeof en.profile;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("profile"))("title") };
}

export default async function ProfilePage() {
  const user = await requireUser();
  if ((await currentSide()) !== "candidate") redirect("/account");
  const db = await asUser();
  const [profile, blocks, notes, identity] = await Promise.all([
    loadProfile(db),
    db.from("company_blocks").select("id, company_name").order("created_at"),
    db.from("candidate_private_notes").select("id, body").order("created_at"),
    db.from("candidate_identity").select("full_name").maybeSingle(),
  ]);
  for (const { error } of [blocks, notes, identity]) check(error, "Load profile page");
  const messages = (await getMessages()) as unknown as typeof en;
  const text = messages.profile;
  const draft = profile?.status === "draft";
  const enough = profile?.items.some((item) => item.kind === "experience" || item.kind === "skill");

  return (
    <>
      <header className="wrap flex flex-wrap items-center justify-between gap-x-5 py-2">
        <Wordmark />
        <nav aria-label={messages.common.mainNav} className="flex gap-x-5">
          <Link href="/talk" className="link inline-flex min-h-11 items-center">{text.back}</Link>
          <Link href="/account" className="link inline-flex min-h-11 items-center">{messages.common.account}</Link>
        </nav>
      </header>
      <main id="main" className="mx-auto w-full max-w-2xl grow px-5 pt-6 pb-20">
        <h1 className="text-4xl">{text.title}</h1>
        {!profile ? <p className="mt-3">{text.empty}</p> : (
          <>
            <p className="mt-3">{!draft ? text.approvedIntro : profile.version > 1 ? text.changedIntro : text.draftIntro}</p>
            {!draft && <form action={startChanges} className="mt-4"><button className="btn btn-quiet">{text.edit}</button></form>}

            <Section title={text.about}>
              <p dir="auto" className="text-lg font-semibold">{profile.headline ?? text.none}</p>
              {profile.summary && <p dir="auto" className="mt-1 whitespace-pre-wrap">{profile.summary}</p>}
              {draft && (
                <Change label={text.change}>
                  <EditForm action={saveAbout} text={text} label={text.save} busy={text.saving}>
                    <Label text={text.headline}><input name="headline" maxLength={160} defaultValue={profile.headline ?? ""} dir="auto" className="field mt-1" /></Label>
                    <Label text={text.summary}><textarea name="summary" maxLength={1200} rows={5} defaultValue={profile.summary ?? ""} dir="auto" className="field mt-1" /></Label>
                  </EditForm>
                </Change>
              )}
            </Section>

            {kinds.filter((kind) => profile.items.some((item) => item.kind === kind)).map((kind) => (
              <Section key={kind} title={text.kinds[kind]}>
                <ul className="flex flex-col gap-5">
                  {profile.items.filter((item) => item.kind === kind).map((item) => <Line key={item.id} item={item} draft={draft} text={text} />)}
                </ul>
              </Section>
            ))}

            {draft && (
              <Change label={text.add}>
                <EditForm action={addItem} text={text} label={text.save} busy={text.saving}>
                  <Label text={text.addKind}><Select name="kind" options={kinds.map((kind) => [kind, text.kinds[kind]])} /></Label>
                  <Label text={text.addText}><textarea name="body" required maxLength={400} rows={2} dir="auto" className="field mt-1" /></Label>
                </EditForm>
              </Change>
            )}

            <Section title={text.preferences}><Wants wants={profile.preferences} draft={draft} text={text} /></Section>
          </>
        )}

        <Section title={text.blocks}>
          <p>{text.blocksHelp}</p>
          <ul className="mt-2 divide-y divide-line">
            {blocks.data!.map((block) => (
              <li key={block.id} className="flex items-center justify-between gap-4">
                <span dir="auto" className="min-w-0 break-words">{block.company_name}</span>
                <EditForm action={changeBlocks} text={text} label={text.remove} busy={text.saving} button="link min-h-11" className="[&>div]:mt-0">
                  <input type="hidden" name="id" value={block.id} /><input type="hidden" name="intent" value="remove" />
                </EditForm>
              </li>
            ))}
          </ul>
          <EditForm action={changeBlocks} text={text} label={text.block} busy={text.saving} className="mt-3">
            <Label text={text.company}><input name="company" required maxLength={160} dir="auto" className="field mt-1" /></Label>
          </EditForm>
        </Section>

        {notes.data!.length > 0 && (
          <Section title={text.notes}>
            <p>{text.notesHelp}</p>
            <ul className="mt-2 divide-y divide-line">
              {notes.data!.map((note) => (
                <li key={note.id} className="flex items-start justify-between gap-4 py-1">
                  <span dir="auto" className="min-w-0 py-2 break-words">{note.body}</span>
                  <form action={removeNote}><button name="id" value={note.id} className="link min-h-11">{text.remove}</button></form>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {draft && (
          <section className="mt-12 rounded-panel bg-white p-5 ring-1 ring-line">
            <h2 className="text-2xl">{text.approveTitle}</h2>
            {!enough ? <p className="mt-2">{text.needMore}</p> : user.is_anonymous ? (
              <>
                <p className="mt-2">{text.needEmail}</p>
                <Link href="/sign-in?next=profile" className="btn mt-4">{text.saveEmail}</Link>
              </>
            ) : (
              <EditForm action={approve} text={text} label={text.approve} busy={text.approving} button="btn">
                <input type="hidden" name="id" value={profile.id} />
                <Label text={text.name} help={text.nameHelp}><input name="name" required maxLength={120} autoComplete="name" dir="auto" defaultValue={identity.data?.full_name ?? ""} className="field mt-1" /></Label>
              </EditForm>
            )}
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="mt-10"><h2 className="mb-3 border-b border-line pb-2 text-xl">{title}</h2>{children}</section>;
}

function Change({ label, children }: { label: string; children: React.ReactNode }) {
  return <details className="mt-1"><summary className="link min-h-11 w-fit cursor-pointer py-2">{label}</summary><div className="pb-3">{children}</div></details>;
}

function Label({ text, help, children }: { text: string; help?: string; children: React.ReactNode }) {
  return <label className="mt-3 block"><span className="font-semibold">{text}</span>{help && <span className="block text-sm text-soft">{help}</span>}{children}</label>;
}

function Select({ name, options, value }: { name: string; options: (readonly [string, string])[]; value?: string | null }) {
  return <select name={name} defaultValue={value ?? undefined} className="field mt-1">{options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>;
}

function Line({ item, draft, text }: { item: Item; draft: boolean; text: Text }) {
  return (
    <li>
      <p dir="auto" className="font-semibold break-words">{item.body}</p>
      {item.quote
        ? <p className="mt-1 break-words text-soft">{item.source === "cv" ? text.fromCv : text.youSaid}: <mark dir="auto" className="text-ink">{item.quote}</mark></p>
        : <p className="mt-1 text-soft">{text.youWrote}</p>}
      {draft && (
        <Change label={text.change}>
          <EditForm action={saveItem} text={text} label={text.save} busy={text.saving}>
            <input type="hidden" name="id" value={item.id} />
            <Label text={text.changeLabel}><textarea name="body" required maxLength={400} rows={2} dir="auto" defaultValue={item.body} className="field mt-1" /></Label>
          </EditForm>
          <EditForm action={saveItem} text={text} label={text.remove} busy={text.saving} button="link min-h-11">
            <input type="hidden" name="id" value={item.id} /><input type="hidden" name="intent" value="remove" />
          </EditForm>
        </Change>
      )}
    </li>
  );
}

function Wants({ wants, draft, text }: { wants: Preferences; draft: boolean; text: Text }) {
  const amount = (minor: number | null) => (minor ? (minor / 100).toLocaleString("en-AE") : "");
  const names = (list: string[]) => list.map((key) => text[key as "remote"]).join(", ");
  const range = wants.salary_max_minor === wants.salary_min_minor ? amount(wants.salary_min_minor) : `${amount(wants.salary_min_minor)} – ${amount(wants.salary_max_minor)}`;
  const rows = [
    [text.salary, wants.salary_min_minor && `${wants.salary_currency} ${range}, ${text.period.toLowerCase()} ${text[wants.salary_period!].toLowerCase()} (${text[wants.salary_basis!].toLowerCase()})`],
    [text.notice, wants.notice_days?.toString()], [text.arrangements, names(wants.arrangements)], [text.areas, wants.areas.join(", ")],
    [text.shifts, names(wants.shifts)], [text.inUae, wants.in_uae === null ? "" : wants.in_uae ? text.yes : text.no],
    [text.visa, wants.visa && text[wants.visa]], [text.other, wants.other],
  ].filter(([, value]) => value);
  return (
    <>
      {rows.length === 0 && <p>{text.none}</p>}
      <dl className="divide-y divide-line">
        {rows.map(([label, value]) => <div key={label} className="py-2"><dt className="text-soft">{label}</dt><dd dir="auto" className="font-semibold break-words">{value}</dd></div>)}
      </dl>
      {draft && (
        <Change label={text.change}>
          <EditForm action={savePreferences} text={text} label={text.save} busy={text.saving}>
            <fieldset>
              <legend className="font-semibold">{text.salary}</legend>
              <p className="text-sm text-soft">{text.salaryHelp}</p>
              <div className="grid gap-x-4 sm:grid-cols-2">
                <Label text={text.from}><input name="salary_min" maxLength={30} defaultValue={amount(wants.salary_min_minor)} className="field mt-1" /></Label>
                <Label text={text.to}><input name="salary_max" maxLength={30} defaultValue={wants.salary_max_minor === wants.salary_min_minor ? "" : amount(wants.salary_max_minor)} className="field mt-1" /></Label>
                <Label text={text.currency}><Select name="salary_currency" value={wants.salary_currency} options={currencies.map((k) => [k, text[k]])} /></Label>
                <Label text={text.period}><Select name="salary_period" value={wants.salary_period} options={(["month", "year", "hour"] as const).map((k) => [k, text[k]])} /></Label>
                <Label text={text.basis}><Select name="salary_basis" value={wants.salary_basis} options={bases.map((k) => [k, text[k]])} /></Label>
              </div>
            </fieldset>
            <Label text={text.notice}><input name="notice_days" inputMode="numeric" maxLength={3} defaultValue={wants.notice_days ?? ""} className="field mt-1" /></Label>
            <Checks name="arrangements" legend={text.arrangements} options={arrangements.map((k) => [k, text[k]])} chosen={wants.arrangements} />
            <Label text={text.areas} help={text.areasHelp}><input name="areas" maxLength={600} dir="auto" defaultValue={wants.areas.join(", ")} className="field mt-1" /></Label>
            <Checks name="shifts" legend={text.shifts} options={shifts.map((k) => [k, text[k]])} chosen={wants.shifts} />
            <div className="grid gap-x-4 sm:grid-cols-2">
              <Label text={text.inUae}><Select name="in_uae" value={wants.in_uae === null ? "" : wants.in_uae ? "yes" : "no"} options={[["", text.notSaid], ["yes", text.yes], ["no", text.no]]} /></Label>
              <Label text={text.visa}><Select name="visa" value={wants.visa ?? ""} options={[["", text.notSaid], ...visas.map((k) => [k, text[k]] as const)]} /></Label>
            </div>
            <Label text={text.other}><textarea name="other" rows={2} maxLength={600} dir="auto" defaultValue={wants.other ?? ""} className="field mt-1" /></Label>
          </EditForm>
        </Change>
      )}
    </>
  );
}

function Checks({ name, legend, options, chosen }: { name: string; legend: string; options: (readonly [string, string])[]; chosen: string[] }) {
  return (
    <fieldset className="mt-3">
      <legend className="font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-x-6">
        {options.map(([key, label]) => (
          <label key={key} className="flex min-h-11 items-center gap-2"><input type="checkbox" name={name} value={key} defaultChecked={chosen.includes(key)} className="size-5 accent-indigo" />{label}</label>
        ))}
      </div>
    </fieldset>
  );
}
