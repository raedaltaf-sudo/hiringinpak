import { z } from "zod";

const schema = z.object({
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
  AI_PROVIDER: z.enum(["fake"]),
});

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
