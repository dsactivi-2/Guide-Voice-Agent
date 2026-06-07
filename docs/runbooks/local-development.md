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

## Day-To-Day

1. Run `pnpm dev`
2. Use `pnpm test:unit` for fast verification
3. Use `pnpm test:web` when validating the web shell
