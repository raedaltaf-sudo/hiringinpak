# Product

Status: the candidate journey up to step 5 is built, by text and by voice (Milestones 2 and 3). The founder moved the first market from Pakistan to Dubai on 24 December 2026. The original brief is [BUILD_PROMPT.md](BUILD_PROMPT.md). Where this file differs from it, [DECISIONS.md](DECISIONS.md) says why.

## What we are building

HiringInDubai (a working name) introduces people to jobs in Dubai through two AI agents. **Sana** gets to know a candidate through conversation and brings them a few roles that fit. **Bilal** turns an employer's need into a clear brief and returns a short, reasoned shortlist. A person reviews every match, and nobody is introduced until both sides agree.

Three promises decide our trade-offs:

1. A candidate is understood before being matched.
2. Nobody is introduced without agreeing to it.
3. Everyone gets an answer.

## Who it is for at launch

| | In scope | Out of scope for now |
|---|---|---|
| Candidates | Software, data, product and design; 1 to 8 years' experience; already in the UAE | Blue-collar and domestic work; helping people abroad move to the UAE; roles reserved for UAE nationals, until a lawyer advises |
| Employers | Startups, technology teams and agencies hiring in Dubai and nearby emirates | Jobs outside the UAE |
| Services | Matching, introductions, status tracking | Visas, payroll, employer of record, native apps, scraping |

The 1 to 8 years is a focus for finding users, not an eligibility rule. The code must not turn anyone away for having more or less, because that would act as an age filter. People outside the UAE can build a profile too. It records that they are not here yet.

## Candidate journey

| Step | What happens | Rule |
|---|---|---|
| 1. Arrive | Sana introduces herself as an AI and asks her first question | No sign-up |
| 2. Consent | A short notice says what is stored and who sees it. One tap accepts | Nothing is stored before this tap |
| 3. Talk | One question at a time, by call or by text, in any mix of languages. A CV is optional | Can stop and resume |
| 4. Save | Once there is something worth saving, Sana asks for an email | Needed to resume on another device |
| 5. Review | The candidate reads, corrects and approves the profile and the quotes behind it | No matching before approval |
| 6. Offer | A role with the company name, reasons, an honest concern, salary range and arrangement | At most 3 open offers at once |
| 7. Decide | Yes, no, or a question. On yes, they see the exact card the employer will see | A yes can be withdrawn until the employer accepts |
| 8. Introduction | The employer accepts and contact details are released to both | Both sides are notified |
| 9. Follow-up | Every status change is sent, including rejection | See "Everyone gets an answer" |

At any time, without contacting us, a candidate can pause, block a company, export everything or delete everything.

**What Sana needs to learn:** work done and personal contribution; skills with evidence; what they want next; expected salary in dirhams, and whether that is the full package or only basic pay; notice period; working arrangement; areas they can work in; whether they are in the UAE and need a visa sponsor; shift hours; benefits that matter; companies to avoid.

**What Sana does not ask:** current salary, ID or passport numbers, nationality, which visa they have or whose it is, age, marital status, religion, family plans or home address. If someone volunteers one of these, it does not enter the profile.

## Employer journey

| Step | What happens | Rule |
|---|---|---|
| 1. Sign up | Work email, company details | |
| 2. Brief | Paste a job description or describe the role | Can start before verification |
| 3. Challenge | Bilal asks what success looks like, separates needs from wishes and questions weak spots | No market claims without enough of our own data |
| 4. Approve | The employer approves a structured brief | Salary range required |
| 5. Verify | An admin verifies the company | No role goes live before this |
| 6. Shortlist | Up to 5 anonymised cards with evidence, gaps and points to check | Everyone shown has already said yes |
| 7. Decide | Accept or decline with a reason | |
| 8. Introduction | Names and contacts released | |
| 9. Track | Introduced, interviewing, offer, hired, closed | Closing needs a reason, and the candidate is told |

Bilal does not accept requirements about nationality, gender, age, religion, marital status or similar. He says so plainly and asks what the job needs. Job ads here often name a nationality, so he will hear this a lot.

Because candidates are asked first, a shortlist takes days, not minutes. Bilal must tell employers this at the start.

## Everyone gets an answer

These times are starting points to test.

| Situation | Limit | If it passes |
|---|---|---|
| Admin review of a proposed match | 1 working day | Alert to admin |
| Candidate response to an offer | 5 days, reminder on day 3 | Offer expires; candidate is told |
| Employer response to a card | 5 working days, reminder on day 3 | Match closes; candidate is told the employer did not respond |
| No update after an introduction | 7 days | Both sides asked for an update |
| Approved profile with no suitable role | 30 days | Sana says so honestly and asks if anything has changed |

## Admin console

Part of the first launch: verify companies; review matches; correct profiles, with the candidate re-approving the change; make a manual introduction that still needs consent from both sides; take over a conversation; handle reports; see drop-off. Admins can read a full conversation only if the candidate gave that separate consent, or asked for a human.

## Measures

Main measure: **introductions accepted by both sides per week**.

Also: discovery conversations completed, profiles approved, candidate yes rate, employer yes rate, days from brief to first introduction, introductions reaching interview, hires, admin minutes per match, AI cost per conversation, match and hire.

## Business model

Free for candidates, always. Employers pay a success fee on hire, starting at 8% of first-year gross salary with a 60-day replacement period. Both are configurable per company and untested. Invoices are settled by bank transfer.

## First launch

Milestones 1 to 5, followed by a security review, with a small invited group. WhatsApp, scheduling, interview preparation, invoicing and referrals come later and will not appear in the interface until they work.

## Order of milestones

Changed by the founder on 24 December 2026. The brief's original order had voice sixth.

| # | Milestone | State |
|---|---|---|
| 1 | Foundation | Built |
| 2 | Sana by text | Built, awaiting review |
| 3 | Sana by voice, in the browser | Built, awaiting review |
| 4 | Bilal by text | |
| 5 | Matching and introductions, then the first launch | |
| 6 | WhatsApp | |
| 7 | Hiring workflow | |
| 8 | Growth | |
