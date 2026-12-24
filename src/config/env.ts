import { z } from "zod";

export type Price = { input: number; cached: number; output: number };

/** "input/cached/output" in US dollars per million tokens. */
const price = z.string().regex(/^\d+(\.\d+)?(\/\d+(\.\d+)?){2}$/).transform((text): Price => {
  const [input, cached, output] = text.split("/").map(Number);
  return { input, cached, output };
});

const base = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
  /** Everyone's AI use together stops for the day at this amount. */
  AI_DAILY_LIMIT_USD: z.coerce.number().positive().default(5),
});
const claude = z.object({
  AI_PROVIDER: z.literal("claude"),
  ANTHROPIC_API_KEY: z.string().min(1),
  AI_CONVERSATION_MODEL: z.string().min(1),
  AI_CONVERSATION_PRICE: price,
  AI_READING_MODEL: z.string().min(1),
  AI_READING_PRICE: price,
});
const unset = { input: 0, cached: 0, output: 0 };
const fake = z.object({ AI_PROVIDER: z.literal("fake") }).transform((value) => ({
  ...value, ANTHROPIC_API_KEY: "", AI_CONVERSATION_MODEL: "fake", AI_READING_MODEL: "fake",
  AI_CONVERSATION_PRICE: unset, AI_READING_PRICE: unset,
}));
const schema = base.and(z.discriminatedUnion("AI_PROVIDER", [claude, fake]));

export type Env = z.infer<typeof schema>;

export function isLocalUrl(url: string | undefined) {
  if (!url || !URL.canParse(url)) return false;
  return ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
}

/**
 * Reads and checks the settings. Fakes are allowed only when the database is on
 * this machine and no hosting platform is detected. There is no setting that
 * switches this rule off, so a fake cannot reach real users by mistake.
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))].join(", ");
    throw new Error(`Missing or invalid settings: ${names}. Run "pnpm local:up" or see .env.example.`);
  }
  const env = result.data;
  const hosted = Boolean(source.VERCEL || source.VERCEL_ENV);
  if (env.AI_PROVIDER === "fake" && (hosted || !isLocalUrl(env.SUPABASE_URL))) {
    throw new Error("The fake AI provider only works with a local database. Refusing to start.");
  }
  return env;
}

let cached: Env | undefined;
export const env = () => (cached ??= parseEnv(process.env));
