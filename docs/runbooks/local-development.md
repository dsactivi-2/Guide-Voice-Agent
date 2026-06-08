# Local Development

## Prerequisites

- Node.js 24+
- pnpm 11+
- Docker / Docker Compose

## First-Time Setup

1. Copy `.env.example` to `.env`
2. Optional for 1Password: copy `.env.1password.example` to `.env.1password`
3. Run `pnpm install`
4. Run `docker compose -f infra/docker-compose.yml up -d`
5. Run `pnpm --filter @voicesales/db db:generate`
6. Run `pnpm --filter @voicesales/db db:push`

## Day-To-Day

1. Run `pnpm dev`
2. Use `pnpm test:unit` for fast verification
3. Use `pnpm test:web` when validating the web shell
4. Use `pnpm dev:control-plane` when you want `API + Voice Gateway + Web` together

## 1Password CLI Path

1. Install and sign in to the 1Password CLI locally
2. Keep non-secret config in `.env`
3. Put only secret references into `.env.1password`
4. Start the control plane with `pnpm dev:control-plane:op`
5. Run `pnpm lint:runtime-profile` for a file-only check of `.env` + `.env.1password`
6. Run `pnpm preflight:live-runtime:op` for a fast local check of required env/1Password values
7. Run `pnpm audit:live-runtime:op` when you want a timestamped PASS/WARN/FAIL report for the live Phase-1 runtime path
8. Use `Settings -> Runtime Profile -> Sync Runtime Profile` or `POST /settings/runtime-profile/sync` when you want to import a `.env.1password` profile into the control-plane store without copying raw secrets into `.env`
9. Use `pnpm sync:runtime-profile:profile <project-name>` when you want the same import path as a repeatable script
10. Use `Settings -> Runtime Profile -> Export Runtime Profile`, `POST /settings/runtime-profile/export`, or `pnpm export:runtime-profile:profile <project-name>` when you want to write the current control-plane provider/runtime state back into `.env.1password.<project-name>` using only stored `op://...` references

## Project-Wise 1Password Isolation

- The current repo supports both workspace-wide and project-wise secret isolation.
- Workspace-wide: use one shared `.env.1password`
- Project-wise: create `.env.1password.<project-name>` files and start with `pnpm dev:control-plane:op:profile <project-name>`
- Project-wise preflight: `pnpm preflight:live-runtime:op:profile <project-name>`
- Project-wise audit: `pnpm audit:live-runtime:op:profile <project-name>`
- Project-wise file lint: `pnpm lint:runtime-profile:profile <project-name>`
- Project-wise sync: `pnpm sync:runtime-profile:profile <project-name>`
- Project-wise export: `pnpm export:runtime-profile:profile <project-name>`
- Recommended 1Password layout:
  - one vault for the platform or environment family
  - one item set or one Environment per project
  - separate OpenAI, Telnyx, and webhook secrets per project
- Example:
  - `.env.1password.acme-b2b`
  - `.env.1password.acme-b2c`
  - `.env.1password.internal-staging`

## Notes

- The local Docker PostgreSQL service is exposed on `localhost:5433` to avoid collisions with host PostgreSQL instances on `5432`.
- Set `SETTINGS_STORE_DRIVER=prisma` in `.env` when you want the API to use PostgreSQL-backed control-plane and call persistence.
- When `SETTINGS_STORE_DRIVER=prisma`, the API, Voice Gateway, and Workers now fail fast on boot if the Prisma schema is missing or the database is unreachable, instead of surfacing delayed `P2021`/connection errors only on the first request.
- Set `CALL_RUNTIME_DRIVER=bullmq` when you want dry-run and runtime call execution to flow through Redis + Workers instead of the in-memory dispatch path.
- `op run --env-file=.env.1password` injects secrets only for the spawned process. Existing environment variables win over values loaded from `.env` files, which keeps the 1Password path compatible with the current package-level `--env-file` usage.
- The live outbound runtime reads `TELNYX_CONNECTION_ID`, `TELNYX_OUTBOUND_VOICE_PROFILE_ID`, `TELNYX_DEFAULT_CALLER_NUMBER`, `TELNYX_PUBLIC_KEY`, and optional `TEST_TARGET_NUMBER_1/2` from the environment or 1Password-backed env files.
- `VOICE_SALES_PROJECT_ID` is optional in pure local development, but recommended for the real Phase-1 runtime. It provides the internal project fallback used by Agent Studio and by unmatched live `Telnyx` runtime events when they must still be attached to a platform project.
- `API_PUBLIC_BASE_URL` is optional but recommended; when set, live outbound calls attach a per-call `Telnyx` `webhook_url` override to `POST /calls/events/telnyx` instead of relying only on connection-level webhook routing.
- `VOICE_GATEWAY_PUBLIC_BASE_URL` is optional but recommended; when set, runtime snapshots and audits can point to the concrete public `OpenAI` SIP webhook endpoint at `POST /webhooks/openai/realtime`.
- The OpenAI SIP webhook path also expects `OPENAI_WEBHOOK_SECRET`; `OPENAI_PROJECT_ID` is optional but recommended so the SIP endpoint can be pinned to a concrete project configuration.
- Default OpenAI realtime runtime values can now also be stored in the control plane via `Settings -> Runtime / Public Routing` or `POST /settings/runtime-settings`: `VOICE_RUNTIME_MODEL`, `VOICE_RUNTIME_VOICE`, `VOICE_RUNTIME_LANGUAGE`, `VOICE_AGENT_NAME`, `VOICE_AGENT_INSTRUCTIONS`, and `VOICE_INITIAL_RESPONSE`. The `OpenAI SIP` webhook path uses those effective values when accepting live calls and opening the sideband session.
- `pnpm audit:live-runtime:op:profile <project-name>` does not print secrets. It only resolves the selected 1Password env file, runs the runtime audit, and writes the JSON report under `reports/runtime-audits/`.
- `pnpm preflight:live-runtime:op:profile <project-name>` also avoids printing secrets and writes a fast JSON report under `reports/runtime-preflights/`.
- `pnpm lint:runtime-profile:profile <project-name>` does not require `op signin`. It only reads `.env` plus `.env.1password.<project-name>` and writes the JSON report under `reports/runtime-profile-lints/`.
- `POST /settings/runtime-profile/sync` stores the selected profile's `op://...` references in the control-plane secret store and syncs the Telnyx provider config from `.env` plus the profile file. Runtime secret resolution then happens lazily when the API or Voice Gateway needs the actual value.
- The control plane now also persists non-secret runtime settings such as `VOICE_SALES_PROJECT_ID`, `OPENAI_PROJECT_ID`, `API_PUBLIC_BASE_URL`, `VOICE_GATEWAY_PUBLIC_BASE_URL`, `TEST_TARGET_NUMBER_1/2`, and the default OpenAI voice-agent runtime fields through `Settings -> Runtime / Public Routing` or `POST /settings/runtime-settings`.
- `POST /settings/runtime-profile/sync` also imports those non-secret runtime settings from `.env` plus the selected profile, so public routing and test targets do not need to live only in process env.
- `pnpm sync:runtime-profile:profile <project-name>` uses the same logic as the API route and writes a JSON report under `reports/runtime-profile-syncs/`.
- `POST /settings/runtime-profile/export` writes the current control-plane provider config and runtime settings back into the selected `.env.1password.<project-name>` file and exports only secret values that are already stored as `op://...` references.
- `pnpm export:runtime-profile:profile <project-name>` uses the same export path and writes a JSON report under `reports/runtime-profile-exports/`.
- Set `RUNTIME_PROFILE_SYNC_NAME=<project-name>` in `.env` when the API should auto-sync that runtime profile on boot.
- `scripts/dev-control-plane-op.sh <project-name>` now exports `RUNTIME_PROFILE_SYNC_NAME=<project-name>` automatically, so the API and Voice Gateway boot against the same selected profile.
