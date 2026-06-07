# ADR 0001: Monorepo And Runtime

## Status

Accepted

## Decision

VoiceSales OS starts as a TypeScript monorepo with separate app entrypoints for:

- `apps/web`
- `apps/api`
- `apps/voice-gateway`
- `apps/workers`

Shared code lives in `packages/*`. The repo uses `pnpm` workspaces and Turborepo.

## Rationale

- Keeps shared-core implementation explicit
- Allows process isolation without fragmenting the domain model too early
- Supports later extraction of heavier services when load requires it

## Consequences

- Configuration and type sharing stay centralized
- Runtime boundaries remain visible from the first phase
- Later production hardening can focus on extraction only where justified
