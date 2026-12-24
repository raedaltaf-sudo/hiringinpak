/** Starts the local Supabase and writes .env.local, so no keys are needed to begin. */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const supabase = (args: string[], quiet = false) =>
  execFileSync("pnpm", ["exec", "supabase", ...args], { encoding: "utf8", stdio: ["ignore", quiet ? "pipe" : "inherit", quiet ? "pipe" : "inherit"] });

// Any extra arguments go to "supabase start", for example: pnpm local:up -x studio
supabase(["start", ...process.argv.slice(2)]);
const output = supabase(["status", "-o", "json"], true);
const status = JSON.parse(output.slice(output.indexOf("{"))) as Record<string, string>;

const values: Record<string, string> = {
  SUPABASE_URL: status.API_URL,
  SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY: status.SECRET_KEY,
};
// Keep anything else the developer has added, including a choice to use the real AI.
const kept = existsSync(".env.local")
  ? readFileSync(".env.local", "utf8").split("\n").filter((line) => line && !Object.keys(values).some((key) => line.startsWith(`${key}=`)))
  : [];
if (!kept.some((line) => line.startsWith("AI_PROVIDER="))) kept.push("AI_PROVIDER=fake");
if (!kept.some((line) => line.startsWith("VOICE_PROVIDER="))) kept.push("VOICE_PROVIDER=fake");
writeFileSync(".env.local", [...Object.entries(values).map(([k, v]) => `${k}=${v}`), ...kept].join("\n") + "\n");
console.log("\nReady. Settings are in .env.local.\n  App:    pnpm dev, then http://127.0.0.1:3000\n  Emails: http://127.0.0.1:54324\n");
