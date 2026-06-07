# Local Development

## Prerequisites

- Node.js 24+
- pnpm 11+
- Docker / Docker Compose

## First-Time Setup

1. Copy `.env.example` to `.env`
2. Run `pnpm install`
3. Run `docker compose -f infra/docker-compose.yml up -d`
4. Run `pnpm --filter @voicesales/db db:generate`
5. Run `pnpm --filter @voicesales/db db:push`

## Day-To-Day

1. Run `pnpm dev`
2. Use `pnpm test:unit` for fast verification
3. Use `pnpm test:web` when validating the web shell

## Notes

- The local Docker PostgreSQL service is exposed on `localhost:5433` to avoid collisions with host PostgreSQL instances on `5432`.
- Set `SETTINGS_STORE_DRIVER=prisma` in `.env` when you want the API to use PostgreSQL-backed control-plane and call persistence.
