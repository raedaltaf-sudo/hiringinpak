# HiringInPak

An AI recruitment platform for Pakistan. Sana works for candidates, Bilal works for employers, and nobody is introduced until both sides agree.

**Working today (Milestones 1 and 2):** talking to Sana by text without signing up, adding a CV, checking and approving the profile she writes, saving with an email, downloading or deleting everything, employer accounts, and a two-factor admin area. Voice comes next. Matching does not exist yet.

Without an AI key, a scripted **test AI** answers. It proves the app works and shows nothing about how good Sana is.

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

`pnpm eval` runs made-up conversations in English, Urdu and Roman Urdu and checks what Sana saved and said. Run it after changing her instructions or the model.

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
