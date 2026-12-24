# HiringInDubai

An AI recruitment platform for Dubai. The repository keeps its first name, `hiringinpak`. Sana works for candidates, Bilal works for employers, and nobody is introduced until both sides agree.

**Working today (Milestones 1 to 3):** calling Sana or typing to her without signing up, adding a CV, checking and approving the profile she writes, saving with an email, downloading or deleting everything, employer accounts, and a two-factor admin area. Matching does not exist yet.

Without keys, a scripted **test AI** answers and a **test voice** hears the same sentence whatever you say. They prove the app works and show nothing about how good Sana is.

## Run it on your computer

You need [Node.js 22 or newer](https://nodejs.org), [pnpm 10](https://pnpm.io/installation) and [Docker Desktop](https://www.docker.com/products/docker-desktop/), with Docker running. No accounts or keys.

```bash
pnpm install
```

```bash
pnpm local:up
```

```bash
pnpm dev
```

The first `local:up` downloads the database and takes a few minutes.

| Address | What it is |
|---|---|
| http://127.0.0.1:3000 | The app |
| http://127.0.0.1:54324 | Inbox. Every email the app sends arrives here, including sign-in codes |
| http://127.0.0.1:54323 | Database viewer |

To see the admin area, sign in once, make that account an admin, then open `/admin`. You need an authenticator app.

```bash
pnpm local:admin you@example.com
```

`pnpm local:down` stops the database. `pnpm local:reset` erases it and starts again.

## Use the real AI

This costs money. Get a key from the [Claude Console](https://platform.claude.com), then set `AI_PROVIDER=claude` and the lines under it from `.env.example` in `.env.local`, and restart the app. All AI use stops for the day at `AI_DAILY_LIMIT_USD`. Never commit `.env.local`.

`pnpm eval` runs made-up conversations in English, Arabic, Hindi and Urdu and checks what Sana saved and said. Run it after changing her instructions or the model.

## Use real voices

Set `VOICE_PROVIDER` in `.env.local`, then restart the app.

| Setting | What you hear |
|---|---|
| `browser` | The speech built into Chrome or Safari. Free, no key |
| `elevenlabs` | Much better voices and listening. Costs money, and needs `ELEVENLABS_API_KEY` and `VOICE_ID` |

`demo/index.html` is a separate page for showing Sana on a phone through claude.ai. See decision 26.

## Checks

| Command | Checks |
|---|---|
| `pnpm typecheck` and `pnpm lint` | Code |
| `pnpm test` | Rules that need no database |
| `pnpm test:db` | Who can see and do what in the database |
| `pnpm build`, then `pnpm test:e2e` | Main journeys in a browser, at phone and desktop size |

The browser tests need Chromium once: `pnpm exec playwright install chromium`.

If Docker cannot download from Supabase's usual registry, use Docker Hub:

```bash
SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io pnpm local:up
```

## Documents

[Product](docs/PRODUCT.md) · [Architecture](docs/ARCHITECTURE.md) · [Decisions](docs/DECISIONS.md) · [Legal questions](docs/legal-questions.md) · [Original brief](docs/BUILD_PROMPT.md)
