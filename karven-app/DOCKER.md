# Running Karven in Docker

The app itself is containerized here; the database stays the hosted Supabase project you
already use for `npm run dev` (see `SETUP.md` / `DEPLOY.md`) — Docker does not run Supabase
locally, it only packages the Next.js app.

## Prerequisites
- Docker Desktop (or Docker Engine) with Compose v2 — `docker compose version` should work.
- A Supabase project with the migrations in `supabase/migrations/` applied, and its API
  credentials (Project Settings → API).

## 1. Configure environment variables
From `karven-app/`:
```bash
cp .env.example .env
```
Fill in `.env` with your Supabase values:
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` — required to build **and** run.
- `SUPABASE_SERVICE_ROLE_KEY` — only needed for the **/users** admin module; can be left blank otherwise.

`.env` is git-ignored and is separate from `.env.local` (which `npm run dev` uses outside Docker) —
Docker Compose reads `.env` automatically.

> **Why the two `NEXT_PUBLIC_*` values must be real before you build:** Next.js inlines
> `NEXT_PUBLIC_*` variables into the compiled JS at `next build` time, not at container start.
> Compose passes them in as build args, so **changing them means rebuilding the image**
> (`docker compose build`), not just restarting the container. The service-role key is read
> at request time instead, so it only needs to be set at container runtime.

## 2. Run it
```bash
docker compose up --build
```
Open http://localhost:3000. This runs the same `next build` / `next start`-equivalent
production server used in deployment (`Dockerfile`'s `runner` stage, via Next's
[standalone output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)),
just packaged as a container instead of hosted on Railway/Vercel.

Stop it with `Ctrl+C`, or `docker compose down`.

## 3. Optional: hot-reload dev mode
To develop inside the container instead (source is bind-mounted, edits reload live):
```bash
docker compose --profile dev up --build dev
```
This runs `next dev` in the container against the same `.env` values.

## Notes
- `docker-compose.yml` builds a local image tagged `karven-app:local`; nothing is pushed anywhere.
- The production image runs as a non-root user and contains no source code or `node_modules` —
  only the traced files `next build` determined the app actually needs (`.next/standalone`).
- Rebuilding after a dependency change: `docker compose build --no-cache app` if you ever need a
  clean slate; normally `docker compose up --build` is enough since Docker layer-caches `npm ci`
  by `package-lock.json`.
