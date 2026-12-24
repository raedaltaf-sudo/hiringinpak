# Architecture

Status: the target design. Milestones 1 and 2 have built accounts, sign-in, the access rules, conversations with Sana, CV reading, profile approval, export and deletion, and the match steps up to an introduction in the database. The rest is planned, and there is no background worker yet. Reasons for the main choices are in [DECISIONS.md](DECISIONS.md).

## Overview

One Next.js application, one Postgres database, and a worker built from the same code.

```mermaid
flowchart LR
  C[Candidate<br/>phone browser] --> APP
  E[Employer] --> APP
  A[Admin] --> APP
  APP[Next.js app<br/>pages, API, agent loop] --> DB[(Supabase<br/>Postgres, Auth, Storage)]
  APP -->|adds jobs| DB
  W[Worker<br/>CV reading, matching, notifications] -->|claims jobs| DB
  APP --> AI[Claude API]
  W --> AI
  W --> M[Email provider]
```

Voice feeds the same conversation engine, and WhatsApp will too.

**A call.** The browser records until the person pauses, then sends the sound to `/api/voice/listen`, which returns words. Those go to `/api/talk` like any typed message, marked as a call. Sana answers first, and her finished sentences are read aloud through `/api/voice/speak` while the rest is still being written. Her notes are saved while the person is listening. With `VOICE_PROVIDER=browser` the phone's own speech does the listening and speaking instead.

### Planned code layout

```
src/app/            pages and API routes, by audience: (candidate), (employer), (admin)
src/domain/         rules with no I/O: salary parsing, match states, scoring, redaction
src/agents/sana/    prompts, tools, goals
src/agents/bilal/   prompts, tools, goals
src/data/candidate/ data access as the signed-in candidate
src/data/employer/  data access as the signed-in employer
src/data/admin/     data access for admins, always logged
src/data/worker/    data access for background jobs
src/providers/      Claude, email, storage scanning, later WhatsApp and voice; each with a fake
src/config/brand.ts product and agent names
messages/           interface text for translation
supabase/migrations/
evals/              AI evaluation cases
```

A lint rule will stop `agents/bilal` and `data/employer` from importing `data/candidate`, `data/admin` or `data/worker`.

## Conversation engine

1. The browser sends a message with an ID it generated. The server saves it before doing anything else. Sending the same ID twice has no further effect.
2. The server loads the transcript and the list of information still needed, and calls the model.
3. The model replies and may call tools. Our code validates every tool call and decides whether to apply it.
4. The reply streams to the browser and is saved. If the connection drops, generation finishes on the server, and the browser fetches anything after the last message it has.

Each conversation handles one turn at a time. Answering a message needs a claim in the database, which expires after 2 minutes if the server dies. The browser keeps an unsent message on the device and repeats the same request until it is answered.

Tools, first set:

| Sana | Bilal |
|---|---|
| `save_facts` (with supporting quote), `remove_fact` | `update_brief` |
| `save_preferences`, `save_private_note` | `mark_requirement` (essential or preferred) |
| `block_company` | `get_market_evidence` (refuses when the sample is too small) |
| `finish_profile` | `present_brief_for_approval` |
| `ask_for_person` | `ask_for_person` |

No tool approves a profile or brief, answers an offer, accepts a candidate or releases contact details. Those are buttons a person presses.

**Model use.** Requests go through one gateway that records model, prompt version, tokens, cost and latency, and handles refusals, schema failures and retries. The fixed instructions come first so they can be cached. Transcripts are only ever added to, because current models reject edited history when their earlier reasoning is replayed; the exact rules must be checked when this is built.

## CV reading

1. Check the file type by content and limit it to 5 MB. The file stays in memory and is never stored.
2. For PDF and DOCX, extract the text on our server and remove identity numbers (Emirates ID, CNIC, Aadhaar), phone numbers, email addresses and labelled personal lines (father's name, religion, marital status, date of birth, address) **before** any text goes to the model.
3. Photos must go to the model to be read, so it sees whatever is on the page. The upload screen says this. Hidden data such as location is removed first, and the same clean-up runs on the text that comes back.
4. The text is something for Sana to ask about. Facts taken from it are marked "From your CV".
5. The text is deleted once the profile is approved, or after 7 days.

## Data model

**People and companies**

| Table | Purpose |
|---|---|
| `candidates` | One per person: `onboarding`, `active`, `paused` or `deleting` |
| `candidate_identity` | Name, email, phone. Kept apart from everything else |
| `candidate_profiles` | Versioned; draft or approved; headline and summary |
| `profile_items` | One fact for a profile version, with its quote and source |
| `profile_preferences` | Salary, notice, arrangement, areas, shifts, benefits |
| `candidate_private_notes` | Things said in confidence. Used only by Sana |
| `company_blocks` | A company, or a typed name and domain if it is not registered |
| `cv_texts` | Cleaned text of a CV, for at most 7 days |
| `companies`, `company_domains`, `company_members` | Employers and their users |
| `company_verifications` | Checks made, by whom, and the outcome |
| `admin_users` | In the unexposed `private` schema. Admins; two-factor authentication required |

**Conversations and roles**

| Table | Purpose |
|---|---|
| `conversations`, `messages` | Transcript, channel, language, position |
| `roles` | `draft`, `awaiting_verification`, `live`, `paused` or `closed` |
| `briefs`, `brief_requirements` | Versioned; each requirement is essential or preferred |
| `role_families`, `skills`, `skill_aliases`, `cities`, `areas` | Editable lists, stored as data |

**Matching** (in the `private` schema, which the API never exposes)

| Table | Purpose |
|---|---|
| `match_runs` | One run for one brief version, with settings used |
| `match_considerations` | Everyone considered, and the step and reason they stopped |
| `matches` | Current state of one candidate and one role; unique pair |
| `match_assessments` | Per-requirement result, evidence IDs, prompt version, model |
| `match_reviews` | Reviewer, decision, reason, changes, time |
| `match_cards` | The exact frozen card shown to the employer |
| `match_events` | Every state change, by whom and why. Never edited |

**Operations**

| Table | Purpose |
|---|---|
| `consents` | Purpose, wording version, time given, time withdrawn |
| `access_log` | Who viewed or shared whose data, and why |
| `jobs` | Background work, attempts, unique key |
| `notifications` | Message, channel, delivery result |
| `ai_calls` | Cost and performance. No message content |
| `reports`, `handoffs` | Scam or harassment reports; requests for a person |

Money is stored as whole minor units with currency, period and gross/net/unknown. The words the person used are kept alongside. Unknown stays unknown until they answer.

## Match states

```mermaid
stateDiagram-v2
  [*] --> proposed
  proposed --> admin_rejected
  proposed --> offered: a person approves
  offered --> candidate_declined
  offered --> expired
  offered --> candidate_accepted: approves the exact card
  candidate_accepted --> presented
  presented --> employer_declined
  presented --> expired
  presented --> introduced: employer accepts
  introduced --> interviewing
  interviewing --> offer_made
  offer_made --> hired
  introduced --> closed
  interviewing --> closed
  offer_made --> closed
  hired --> [*]
```

`withdrawn` can be reached from any state before `hired` when the candidate withdraws, blocks the company or deletes their account, or the role closes.

- One database function makes every state change. It checks the current state, who is acting and whether consent is still valid, and writes the event in the same transaction.
- A move to `introduced` requires a human review, the candidate's acceptance of that exact card, the employer's acceptance, a verified company and no block.
- If the profile or brief changes materially before the candidate accepts, the match is assessed and reviewed again.
- Every ending queues a message to the affected person. `admin_rejected` does not, because the candidate was never offered the role.

## Matching

1. **Filters, in SQL.** Active, approved and consented; verified company; no block; salary overlap; arrangement and area; shift; in the UAE, and whether the employer will sponsor a visa. An unknown value passes and is flagged, never treated as a failure.
2. **Retrieval, up to 50.** Structured skill and experience matching with aliases, plus Postgres text search. Vector search plugs in behind the same interface when volume needs it (decision 8).
3. **Assessment.** The model receives the approved profile, evidence and brief, with no identity details. For each requirement it returns met, partly met, not met or unknown, with evidence IDs. Our code rejects a "met" or "partly met" with no valid evidence.
4. **Score.** Our code calculates it from those results. The model does not choose the number.
5. **Two-way check.** The role is checked against the candidate's preferences. Conflicts become the "honest concern" or stop the match.
6. **Human review.** A qualified person sees the evidence and score, and can change, approve or reject. They can also see who was considered and not proposed. Nothing is shown to either side before this.

Salary and shift conflicts are never described to an employer as weaknesses of the person. University names and CGPA are not sent to the assessor.

**Anonymised cards.** Names, contact details, employer names, universities, links and unusual project names are removed. An employer becomes a description such as "a mid-sized fintech in Dubai". The candidate sees this card and can remove anything that could identify them.

**Decline reasons.** An employer's reason can adjust the brief only if it relates to the job and the employer confirms the change. Reasons mentioning a protected characteristic are ignored and flagged to an admin.

## Access rules

Row-level security is on for every table, with no access by default.

| Data | Candidate | Employer | Worker | Admin |
|---|---|---|---|---|
| Own identity, profile, preferences | Read, write | No | Only what the job needs | Read, logged |
| Private notes | Read, delete | **Never** | **Never** | Never by default |
| Full conversation | Own | Own | Only for the job | With consent or request for help |
| CV text | Own | **Never** | No | No |
| Anonymised card | Own | Own roles, once `presented` | Create | Read |
| Candidate name and contact | Own | Only once `introduced` | Notifications only | Read, logged |
| Brief | Once offered, the shared part | Own company | Read | Read |
| Match scores and reviews | No | No | Write scores | Read, write |

How this is enforced:

- Candidate and employer requests, **including the agents' tool calls**, reach the database as the signed-in user. Bilal therefore cannot load private notes, even if tricked by a prompt.
- Background jobs use separate database roles with only the columns they need. The matching role cannot read `candidate_identity` or `candidate_private_notes`.
- Employers have no access to candidate tables. They read `match_cards`, plus one function that returns contact details only for an `introduced` match.
- The unrestricted Supabase service key is limited to account administration, on the server.
- Anonymous visitors are real, limited accounts and can become permanent by adding an email.

Tests will try to break each "Never" and "No" above.

## Data lifetimes

These are defaults to confirm with a lawyer.

| Data | Kept |
|---|---|
| CV file | Never stored |
| CV text | Until approval, at most 7 days |
| Unsaved anonymous conversations | 30 days without activity |
| Conversations and profiles | Until deleted; reminder after 12 months without activity |
| Voice recordings | Never stored by us. The voice service may keep them under its own terms |

Deletion is a job that removes files, transcripts, profile, evidence, search data and identity, then checks nothing is left. Frozen cards and match records lose everything about the person. Employers are told to delete what they received after an introduction. Backups and the AI provider's own retention period need to be stated in the privacy notice.

## Security

- Text from users, CVs and job descriptions is passed to models as marked data, and no model output can cross a permission boundary.
- Signed file links last 5 minutes.
- Limits per account and per IP on sign-in, codes, uploads and AI use, plus a daily AI spending cap. Mobile users often share an IP address, so IP limits must be generous.
- Logs contain IDs, never message content or personal details.
- The app refuses to start in production if any fake provider is selected or a required secret is missing.

## Testing

| Layer | Tool | Covers |
|---|---|---|
| Rules | Vitest | Salary parsing, match states, scoring, redaction |
| Database | Vitest against real Postgres | Every access rule, as each type of user |
| Journeys | Playwright at 360px and desktop | Main paths, dropped connections, empty and error states |
| Agents | Evaluation set | Extraction, invented facts, leaks, injection, tone, in three language styles |
| Fairness | Evaluation set | Same profile with only name or gendered wording changed |

Fakes return fixed answers, so they prove our code works, not that the AI is good. Only an evaluation run against the real API can show that, and it costs money, so it runs on request.

**Local database.** Development, CI and the cloud session all run the real Supabase stack in Docker, so access rules are tested against the same Postgres and sign-in service that production uses.

## Estimated AI cost

Rough estimates from list prices, using a stronger model throughout. Not measured yet: `pnpm eval` with the real AI reports the cost.

| Activity | Assumption | Estimate |
|---|---|---|
| Discovery conversation | 40 turns, cached instructions | about $0.50 |
| Matching one role | 50 candidates assessed | about $3 |
