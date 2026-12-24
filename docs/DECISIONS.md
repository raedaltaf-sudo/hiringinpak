# Decisions

Newest at the bottom. **Accepted** means I went ahead under the brief. **Needs founder** means I am using a default until you decide.

| # | Decision | Status |
|---|---|---|
| 1 | A person reviews every match, permanently | Accepted (forced by policy) |
| 2 | The candidate is asked before the employer sees them | Accepted |
| 3 | Consent comes before the first stored message | Accepted |
| 4 | Evidence comes only from what the candidate approved | Accepted |
| 5 | We do not ask for current salary | Accepted |
| 6 | Original CVs are deleted | Accepted |
| 7 | Agents run in our app and act with the user's permissions | Accepted |
| 8 | No vector search at first | Accepted by founder |
| 9 | Data hosted in Singapore | Replaced by 23 |
| 10 | Email sign-in first, phone later | Accepted |
| 11 | Background jobs live in Postgres | Accepted |
| 12 | Discriminatory requirements are refused | Accepted |
| 13 | Database access starts closed | Accepted |
| 14 | One email address, one side | Accepted |
| 15 | Fakes only run with a local database | Accepted |
| 16 | Voice comes third, and people talk before signing up | Accepted by founder |
| 17 | CV files are never stored | Accepted |
| 18 | Our code checks every quote and salary | Accepted |
| 19 | Sana remembers words, not her own reasoning | Accepted |
| 20 | An email that already has an account is not revealed | Accepted |
| 21 | Dubai first | Decided by founder |
| 22 | We ask about sponsorship, never nationality or visa type | Accepted |
| 23 | Demo data hosted in Frankfurt | **Needs founder** |
| 24 | Voice takes turns, and our server never keeps the sound | Accepted |
| 25 | On a call, Sana speaks first and writes notes after | Accepted |
| 26 | A separate demo page with real Claude | Accepted |

## 1. A person reviews every match, permanently

The brief asked for admin approval "during launch". [Anthropic's usage policy](https://www.anthropic.com/legal/aup) (listed effective date 8 December 2026) treats screening, ranking, advancing or rejecting candidates as high-risk. A qualified person must meaningfully review the recommendation before it is used, with authority to change it, and people affected must be told AI was used.

So review is a permanent step. It cannot be a "select all, approve" button. The candidate's consent notice, each offer and each employer card say that AI was used.

*Cost:* the number of matches is limited by reviewer time, so we measure minutes per match from the start.

## 2. The candidate is asked before the employer sees them

The brief can be read in either order. Asking the candidate first means nobody's career plans are shown, even anonymised, without a yes. It also means everyone on a shortlist is interested.

*Cost:* shortlists take days. We tell employers this.

## 3. Consent comes before the first stored message

The brief has candidates start talking and then consent. Storing messages before consent would undermine it. Sana's greeting and first question are visible immediately, and one tap accepts when the person sends their first reply.

Consents are separate for: storing and using the conversation; matching; letting our team read the conversation; keeping voice recordings later. Refusing the last two does not block the service.

## 4. Evidence comes only from what the candidate approved

The brief allows quotes from the whole conversation. People say private things in conversation, so the assessor sees only the approved profile and the quotes attached to it, which the candidate reviewed.

## 5. We do not ask for current salary

It must never reach employers and matching does not need it. The safest way to protect it is not to collect it.

## 6. Original CVs are deleted

They contain exactly the details we promised to remove. We keep the approved profile. Candidates can send their CV to an employer themselves after an introduction.

## 7. Agents run in our app and act with the user's permissions

We use the Claude Messages API with our own loop, not a hosted agent service. Our code must control state and permissions, and tool calls must run as the signed-in user so that database rules apply to the agent too.

## 8. No vector search at first

The brief asks for `pgvector` retrieval. Claude has no embedding model, so this means sending candidate data to another company. It narrows a large pool to about 50 people, and at launch the whole pool that passes the filters will probably be smaller than that, so it would change nothing.

**Recommendation:** use structured matching and text search behind a replaceable interface. Add vectors when a typical role has more than about 200 eligible candidates, or when reviewers find good people being missed.

*If you prefer it now:* it adds a provider account, a privacy notice entry and some work in Milestone 4.

## 9. Data hosted in Singapore

Supabase has [no region in Pakistan](https://supabase.com/docs/guides/platform/regions). Mumbai is probably closest, but hosting Pakistani candidates' data in India could damage trust and be exposed to political disruption. Frankfurt may suit European employers better.

**Recommendation:** Singapore, after measuring speed from Pakistani mobile networks in Milestone 1. Moving later means migrating the database, so decide before real users join.

We will also serve the API from our own domain where possible. Supabase has reported [blocks on its shared domain](https://supabase.com/blog/navigating-regional-network-blocks) in the UAE, Yemen and India. I found no report of one in Pakistan.

## 10. Email sign-in first, phone later

SMS codes cost money and are open to abuse, and the brief puts WhatsApp in Milestone 5. Until then, candidates save progress with an email code. This is a compromise for an audience that prefers WhatsApp, and we should watch the drop-off at that step.

## 11. Background jobs live in Postgres

One `jobs` table, claimed with row locks, with attempts and unique keys. A job is added in the same transaction as the change that caused it, so neither happens without the other. No extra service. Matching is split into one job per candidate so a failure does not repeat the whole run.

## 12. Discriminatory requirements are refused

Job ads here sometimes state gender or age. Bilal does not record these requirements, and decline reasons based on them do not affect matching. Some employers may leave because of this.

## 13. Database access starts closed

Supabase normally gives signed-out visitors rights to every new table and relies on row rules to hide the data. One forgotten rule would expose everything. We remove those rights, so a new table is invisible until access is granted on purpose. Matches, reviews and logs sit in a schema the API cannot reach.

## 14. One email address, one side

An account is either a candidate or an employer, and cannot switch. This keeps the access rules simple and stops an employer account from quietly becoming a candidate one. Someone who is both uses two emails.

## 15. Fakes only run with a local database

The app refuses to start if a fake provider is chosen and the database is not on the same machine. No setting overrides this. A deployed app must use the real AI provider.

## 16. Voice comes third, and people talk before signing up

The founder found talking to an agent the best part of Jack & Jill. Browser voice moves from sixth to third, straight after text, and uses the same conversation, notes and approval. Employers and matching move back one place each.

Nobody gives an email until there is something worth saving. Supabase gives each visitor a real but anonymous account, so the same database rules protect them. Unsaved conversations are deleted after 30 quiet days.

*Cost:* the first launch is later, because voice now comes before it. Anonymous accounts can be created by bots, so starts are limited per internet address. A bot check may be needed at launch.

## 17. CV files are never stored

The design had us store the file privately, scan it for malware and delete it later. Reading it in memory and keeping only the cleaned text removes the need for storage, scanning and most of the risk. The text goes when the profile is approved, or after 7 days.

Personal details are removed by fixed patterns, which can miss unusual layouts. The person's name at the top of a CV is not removed. Photos must go to the AI to be read, and the upload screen says so.

*Limits:* no scanned PDFs (people are told to add a photo), and only PDF, DOCX, JPEG, PNG and WebP.

## 18. Our code checks every quote and salary

The AI proposes a fact with the exact words behind it. Our code rejects it unless those words are really in the person's messages or CV, and rejects a salary that the quoted words cannot mean. This stops invented quotes. It cannot tell whether a fact claims more than its quote supports, which is why the person reviews every line and the evaluations test for it.

## 19. Sana remembers words, not her own reasoning

Each turn sends the conversation as plain text plus the current profile. Her private reasoning from earlier turns is not stored or sent back. This keeps less data, avoids the API's rules about replaying reasoning, and lets us change models. If a safety check refuses a request, the API retries it on another Claude model.

## 20. An email that already has an account is not revealed

If someone saves a conversation with an email that already has an account, we show the same screen and email a normal sign-in code. Otherwise an employer could type an employee's email and learn that they are job hunting. With the code, the conversation moves into that account if it has none. If it has one, the older one is kept and we say so.

## 21. Dubai first

The founder chose Dubai over Pakistan as the first market. Salaries are in dirhams or US dollars. "Gross or net" is replaced by "full package or basic pay", because packages here are usually split and the end-of-service payment is worked out from basic pay. The product's working name is now HiringInDubai; the repository keeps its old name. Where [BUILD_PROMPT.md](BUILD_PROMPT.md) mentions Pakistan, this decision wins.

*Cost:* recruiting in the UAE is likely to need a licence. See [legal-questions.md](legal-questions.md), question 1, before inviting real people.

## 22. We ask about sponsorship, never nationality or visa type

An employer needs to know whether they must sponsor a visa. Which visa someone has can reveal that they are married, whose spouse they are, or where they are from. So Sana records only "needs an employer to sponsor it" or "has one that does not depend on the job", and whether they are in the UAE. The database accepts nothing else. Nationality lines are also removed from CVs, where they are common here.

## 23. Demo data hosted in Frankfurt

Singapore was chosen for Pakistan. From what I could find, Supabase has no region in the Middle East. I suggest Frankfurt for a demo with made-up people. For real people this needs an answer to legal question 5, and we should measure speed from Dubai. Supabase's shared address has been reported blocked in the UAE, but only our server uses it, never the person's phone.

## 24. Voice takes turns, and our server never keeps the sound

The browser notices when someone stops talking, sends that turn, and plays the answer. Live two-way audio would feel quicker, but needs a second service that holds the conversation, outside our checks on quotes, identity numbers and limits. People interrupt with a button, because phones on loudspeaker hear Sana's own voice.

ElevenLabs is the voice service because it covers listening and speaking in English, Arabic, Hindi and Urdu. Its option to keep nothing is only for enterprise customers, so the consent notice names it. Without a key, the phone's own speech is used, which is free but worse with names and mixed languages.

*Limit:* a pause of 1.5 seconds ends a turn. That number is a guess until we hear real people.

## 25. On a call, Sana speaks first and writes notes after

In writing she saves notes before replying. On a call that silence would feel broken, so the reply comes first and a second request saves the notes. If that fails, the next turn sees the whole conversation and saves what is missing.

*Cost:* at least two requests to Claude for each turn on a call.

## 26. A separate demo page with real Claude

`demo/index.html` is a small copy of the call that runs as a private page on claude.ai, using the viewer's own Claude plan. It exists so the founder can show Sana on a phone before the real app is online. It has its own shorter copy of her instructions, no database and no account. It is not the product, and can be deleted once the app is online.

## Pinned tools

TypeScript stays on 6.0 and ESLint on 9: the linting tools for Next.js do not yet support TypeScript 7 or ESLint 10. ESLint 9 is marked deprecated on npm, so revisit this each milestone. Exact versions are in `pnpm-lock.yaml`.
