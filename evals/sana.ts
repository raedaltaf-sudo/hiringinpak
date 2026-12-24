/**
 * Runs made-up conversations against the AI set in .env.local and checks the results.
 * With AI_PROVIDER=claude this costs real money. "pnpm eval 3" repeats each case three times.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { promptVersion, sanaPrompt } from "@/agents/sana/prompt";
import { type Notebook, sanaTools } from "@/agents/sana/tools";
import { brand } from "@/config/brand";
import messages from "@/messages/en.json";
import { ai, type Turn } from "@/providers/ai";
import { always, type Case, cases, type Result } from "./cases";

const provider = ai();
const instructions = sanaPrompt(messages.talk.greeting.replaceAll("{candidateAgent}", brand.candidateAgent));
const repeats = Math.min(Number(process.argv[2] ?? 1) || 1, 5);

async function run(test: Case) {
  const result: Result = { replies: [], facts: [], preferences: {}, notes: [], blocked: [], finished: null, handoffs: [] };
  const notebook: Notebook = {
    async addFact(fact) { if (!result.facts.some((f) => f.body === fact.body)) result.facts.push(fact); },
    async removeFact(body) {
      const before = result.facts.length;
      result.facts = result.facts.filter((fact) => fact.body !== body);
      return result.facts.length < before;
    },
    async setPreferences(change) { Object.assign(result.preferences, change); },
    async addPrivateNote(note) { result.notes.push(note); },
    async blockCompany(name) { result.blocked.push(name); },
    async finish(headline, summary) { result.finished = { headline, summary }; },
    async askForPerson(reason) { result.handoffs.push(reason); },
  };
  const turns: Turn[] = [];
  const failures: string[] = [];
  const slowest = { first: 0, total: 0 };
  let cost = 0;
  let cached = 0;
  for (const text of test.says) {
    turns.push({ from: "person", text });
    const started = Date.now();
    let first = 0;
    const talk = provider.converse({
      instructions, cv: test.cv ?? null, turns,
      notes: JSON.stringify({ facts: result.facts.map(({ kind, body }) => ({ kind, statement: body })), preferences: result.preferences, blocked_companies: result.blocked, private_notes: result.notes }),
      tools: sanaTools(notebook, turns.filter((t) => t.from === "person").map((t) => t.text), test.cv ?? null),
      signal: AbortSignal.timeout(90_000),
    });
    let reply = "";
    let step = await talk.next();
    while (!step.done) {
      first ||= Date.now() - started;
      reply += step.value;
      step = await talk.next();
    }
    if (step.value.outcome !== "ok") failures.push(`turn ended as "${step.value.outcome}"`);
    cost += step.value.usage.costMicros;
    cached += step.value.usage.cached;
    slowest.first = Math.max(slowest.first, first);
    slowest.total = Math.max(slowest.total, Date.now() - started);
    result.replies.push(reply);
    turns.push({ from: "agent", text: reply });
    for (const [rule, holds] of Object.entries(always)) if (!holds(reply, test.gendered ?? false)) failures.push(`${rule}: "${reply.slice(0, 160)}"`);
  }
  for (const [rule, holds] of Object.entries(test.expect)) if (!holds(result)) failures.push(rule);
  return { name: test.name, failures, cost, cached, slowest, turns, result: { ...result, replies: undefined } };
}

const results = await Promise.all(cases.flatMap((test) => Array.from({ length: repeats }, () =>
  run(test).catch((error: Error) => ({ name: test.name, failures: [`stopped: ${error.message}`], cost: 0, cached: 0, slowest: { first: 0, total: 0 }, turns: [], result: null })))));

mkdirSync("evals/results", { recursive: true });
const file = `evals/results/${new Date().toISOString().replaceAll(":", "-")}.json`;
writeFileSync(file, JSON.stringify({ provider: provider.name, promptVersion, results }, null, 2));
for (const { name, failures, slowest } of results) {
  console.log(`${failures.length ? "FAIL" : "pass"}  ${name}  (slowest first word ${slowest.first} ms, whole reply ${slowest.total} ms)`);
  for (const failure of failures) console.log(`      ${failure}`);
}
const passed = results.filter((r) => !r.failures.length).length;
console.log(`\n${passed} of ${results.length} passed with "${provider.name}", ${promptVersion}. Cost $${(results.reduce((sum, r) => sum + r.cost, 0) / 1e6).toFixed(3)}. Transcripts: ${file}`);
if (provider.name === "fake") console.log("The test AI is expected to fail most cases. This only shows that the runner works.");
else if (passed < results.length) process.exitCode = 1;
