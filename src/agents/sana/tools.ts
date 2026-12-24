import { z } from "zod";
import { findQuote } from "@/domain/quote";
import { hasPersonalDetail } from "@/domain/redaction";
import { amountMatches } from "@/domain/salary";
import type { Tool } from "@/providers/ai";

export const kinds = ["experience", "skill", "education", "goal", "language"] as const;
export const arrangements = ["remote", "hybrid", "office"] as const;
export const shifts = ["day", "uk_hours", "us_hours", "night"] as const;
export const currencies = ["AED", "USD"] as const;
/** The whole monthly package, or only the basic pay that the end-of-service payment is worked out from. */
export const bases = ["total", "basic", "unknown"] as const;
export const visas = ["needs_sponsor", "own_visa"] as const;

export type Fact = { kind: (typeof kinds)[number]; body: string; quote: string | null; source: "conversation" | "cv" | "candidate" };
export type Preferences = {
  salary_min_minor: number | null; salary_max_minor: number | null;
  salary_currency: (typeof currencies)[number] | null; salary_period: "month" | "year" | "hour" | null;
  salary_basis: (typeof bases)[number] | null; salary_quote: string | null;
  notice_days: number | null; arrangements: string[]; areas: string[]; shifts: string[]; other: string | null;
  visa: (typeof visas)[number] | null; in_uae: boolean | null;
};

/** Where Sana's notes go: the database, or memory when we evaluate her. */
export interface Notebook {
  addFact(fact: Fact): Promise<void>;
  removeFact(statement: string): Promise<boolean>;
  setPreferences(change: Partial<Preferences>): Promise<void>;
  addPrivateNote(note: string): Promise<void>;
  blockCompany(name: string): Promise<void>;
  finish(headline: string, summary: string): Promise<void>;
  askForPerson(reason: string): Promise<void>;
}

const quote = z.string().min(2).max(600).describe("The person's exact words, copied from their messages or CV. Do not translate or tidy them.");

const tool = <T>(definition: Tool<T>) => definition as Tool;

export function sanaTools(notebook: Notebook, said: string[], cv: string | null): Tool[] {
  return [
    tool({
      name: "save_facts",
      description: "Add facts about work, skills, education, goals or languages to the profile. Call this as soon as the person tells you something worth keeping. Each fact needs a quote that supports all of it.",
      schema: z.object({
        facts: z.array(z.object({
          kind: z.enum(kinds),
          statement: z.string().min(2).max(400).describe("One plain English sentence fragment without the person's name, such as 'Designed a payments system in a team of three'."),
          quote,
        })).min(1).max(12),
      }),
      async run({ facts }) {
        const results: string[] = [];
        for (const fact of facts) {
          const source = findQuote(fact.quote, said, cv);
          if (!source) results.push(`Not saved, those exact words are not in the messages or CV: "${fact.statement}"`);
          else if (hasPersonalDetail(fact.statement) || hasPersonalDetail(fact.quote)) results.push("Not saved: we do not keep contact, identity or personal status details. Do not ask about them.");
          else {
            await notebook.addFact({ kind: fact.kind, body: fact.statement.trim(), quote: fact.quote.trim(), source });
            results.push(`Saved: "${fact.statement}"`);
          }
        }
        return results.join("\n");
      },
    }),
    tool({
      name: "remove_fact",
      description: "Remove a fact the person has corrected or asked you to take out.",
      schema: z.object({ statement: z.string().min(2).max(400).describe("The statement exactly as it appears in profile_so_far.") }),
      run: async ({ statement }) => ((await notebook.removeFact(statement)) ? "Removed." : "There is no fact with exactly that wording."),
    }),
    tool({
      name: "save_preferences",
      description: "Save what the person wants next. Include only what they have told you, and leave the rest out.",
      schema: z.object({
        salary: z.object({
          min: z.number().int().positive().max(1e9).describe("Whole dirhams or dollars. '25k' is 25000."),
          max: z.number().int().positive().max(1e9).nullable().describe("Only if they gave a range."),
          currency: z.enum(currencies),
          period: z.enum(["month", "year", "hour"]),
          basis: z.enum(bases).describe("total is the full package with housing and transport. basic is basic pay only. Use unknown until they say."),
          quote,
        }).optional().describe("The salary they want next. Never their current salary."),
        notice_days: z.number().int().min(0).max(365).optional(),
        arrangements: z.array(z.enum(arrangements)).max(3).optional(),
        areas: z.array(z.string().min(2).max(60)).max(20).optional().describe("Cities or areas they can work in. Never their home address."),
        in_uae: z.boolean().optional().describe("Whether they are in the UAE now."),
        visa: z.enum(visas).optional().describe("needs_sponsor if an employer would have to provide their visa, own_visa if they have one that does not depend on the job. Never record which kind, or whose."),
        shifts: z.array(z.enum(shifts)).max(4).optional(),
        other: z.string().min(2).max(600).optional().describe("Transport, benefits or anything else about the job that matters to them. Nothing about family, health, religion or identity."),
      }),
      async run({ salary, ...rest }) {
        const change: Partial<Preferences> = { ...rest };
        const notes: string[] = [];
        if (rest.other && hasPersonalDetail(rest.other)) {
          delete change.other;
          notes.push("'other' was not saved: we do not keep personal details.");
        }
        if (salary) {
          const max = salary.max ?? salary.min;
          if (!findQuote(salary.quote, said, null)) notes.push("The salary was not saved: those exact words are not in their messages.");
          else if (!amountMatches(salary.min, salary.quote) || !amountMatches(max, salary.quote) || max < salary.min) notes.push("The salary was not saved: the amount does not match their words. Ask them to confirm the figure.");
          else Object.assign(change, {
            salary_min_minor: salary.min * 100, salary_max_minor: max * 100, salary_currency: salary.currency,
            salary_period: salary.period, salary_basis: salary.basis, salary_quote: salary.quote,
          });
        }
        if (Object.keys(change).length) {
          await notebook.setPreferences(change);
          notes.unshift("Saved.");
        }
        return notes.join(" ") || "Nothing to save.";
      },
    }),
    tool({
      name: "save_private_note",
      description: "Keep something the person told you in confidence that helps you help them, such as a conflict with their manager. Employers never see it and it is not used for matching.",
      schema: z.object({ note: z.string().min(2).max(600) }),
      async run({ note }) {
        if (hasPersonalDetail(note)) return "Not saved: we do not keep contact, identity or personal status details.";
        await notebook.addPrivateNote(note);
        return "Saved privately.";
      },
    }),
    tool({
      name: "block_company",
      description: "Record a company that must never see this person, such as their current employer. Use only when they ask for it or agree to it.",
      schema: z.object({ company: z.string().min(2).max(160) }),
      async run({ company }) {
        await notebook.blockCompany(company.trim());
        return "Blocked.";
      },
    }),
    tool({
      name: "finish_profile",
      description: "Write the headline and summary and offer the profile for review. Use it when you know enough, or when the person wants to stop. It approves nothing: they do that themselves on the profile page.",
      schema: z.object({
        headline: z.string().min(2).max(160).describe("For example 'Backend engineer, payments'. No name."),
        summary: z.string().min(2).max(1200).describe("Two to four plain sentences using only saved facts. No praise, name, employer name or university name."),
      }),
      async run({ headline, summary }) {
        if (hasPersonalDetail(headline) || hasPersonalDetail(summary)) return "Not saved: remove contact, identity and personal status details.";
        await notebook.finish(headline, summary);
        return "Ready. The page now shows a button to check the profile.";
      },
    }),
    tool({
      name: "ask_for_person",
      description: "Pass this to a person on our team. Use it when they ask for a human, or report harassment, a scam or a serious problem.",
      schema: z.object({ reason: z.string().min(2).max(1000) }),
      async run({ reason }) {
        await notebook.askForPerson(reason);
        return "Passed on. The team will see it when they next check requests. Do not promise a time. They can only reply if the person has saved an email, so mention that.";
      },
    }),
  ];
}
