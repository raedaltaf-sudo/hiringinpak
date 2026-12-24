import { useTranslations } from "next-intl";

const mark = { mark: (words: React.ReactNode) => <mark>{words}</mark> };

export function ExampleConversation() {
  const t = useTranslations("home.example");
  const turns = [
    ["agent", "q1"], ["you", "a1"], ["agent", "q2"], ["you", "a2"], ["agent", "q3"], ["you", "a3"],
  ] as const;
  return (
    <figure className="overflow-hidden rounded-panel bg-white ring-1 ring-line">
      <figcaption className="px-5 pt-4 text-sm text-soft">{t("label")}</figcaption>
      <ol className="flex flex-col gap-3 px-5 py-4">
        {turns.map(([who, key]) => (
          <li key={key} className={who === "you" ? "max-w-[85%] self-end rounded-2xl rounded-ee-sm bg-paper px-4 py-2.5" : "max-w-[90%]"}>
            <span className={who === "you" ? "sr-only" : "block text-sm font-semibold text-indigo"}>{t(who)}</span>
            <span lang={who === "you" ? "ur-Latn" : undefined}>{t.rich(key, mark)}</span>
          </li>
        ))}
      </ol>
      <div className="border-t border-line px-5 py-4">
        <h2 className="text-base">{t("notesTitle")}</h2>
        <ul className="mt-2 flex flex-col gap-1.5">
          {(["note1", "note2", "note3"] as const).map((key) => (
            <li key={key} className="border-s-4 border-marker ps-3">{t(key)}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-soft">{t("notesFoot")}</p>
      </div>
    </figure>
  );
}
