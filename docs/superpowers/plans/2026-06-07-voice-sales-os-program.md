# VoiceSales OS Program Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build VoiceSales OS as a production-ready internal outbound voice sales platform on Telnyx + OpenAI Realtime/SIP with a shared core and parallel B2B/B2C sales layers.

**Architecture:** Start with a modular monolith platform boundary for the core product, but isolate operationally distinct processes for the web UI, API, voice gateway, and background workers. Normalize provider events early, keep workflows asynchronous, and reserve hard edges for later extraction of services where load or risk justifies it.

**Tech Stack:** TypeScript, `pnpm` workspace, Turborepo, Next.js, Fastify, PostgreSQL, Redis, Prisma, BullMQ, OpenTelemetry, Docker Compose, Vitest, Playwright, OpenAI Agents SDK / Realtime integration, Telnyx voice APIs.

---

## Plan Structure

This program is too broad for a single executable plan without losing quality. It is intentionally split into:

- a program roadmap covering all phases and MVPs
- one detailed executable plan for `Phase 0`
- follow-on detailed plans for later phases once each preceding phase is complete and reviewed

## File Structure Target

### Repo layout

- `apps/web`
- `apps/api`
- `apps/voice-gateway`
- `apps/workers`
- `packages/db`
- `packages/domain`
- `packages/config`
- `packages/ui`
- `packages/testing`
- `infra/docker-compose.yml`
- `docs/superpowers/specs/2026-06-07-voice-sales-os-design.md`
- `docs/superpowers/plans/2026-06-07-voice-sales-os-program.md`
- `docs/superpowers/plans/2026-06-07-voice-sales-os-phase-0-foundation.md`
- `docs/runbooks/`
- `docs/adrs/`

## Delivery Strategy

### Phase rule

- Every phase must end with a fully functional MVP for that phase scope.
- "Functional" means an operator can use the delivered path end-to-end in the product, not just view placeholder screens or partially wired forms.
- No phase is complete if its user-facing output is only descriptive, mocked, or disconnected from the acceptance flow.
- If a phase spans UI, API, and runtime layers, the MVP must prove that those layers work together for the phase goal.
- Every setting, toggle, form, and action visible in a phase MVP must already be wired to the real destination for that phase.
- Do not ship decorative settings panels. A setting is only allowed in the UI if it already affects stored state, runtime behavior, workflow execution, reporting, or another concrete phase-owned path.
- If a downstream system is not yet part of the current phase, its future settings stay out of the MVP UI until that wiring exists.

### Platform shape

- One operator tenant
- Multiple projects inside the tenant
- Shared data and admin plane
- B2B and B2C differentiated by `flow_type` and playbook configuration, not by separate products

### Process boundaries

- `apps/web`: operator UI
- `apps/api`: authenticated product API and orchestration facade
- `apps/voice-gateway`: provider webhooks, telephony, and realtime voice runtime bridge
- `apps/workers`: jobs, retries, exports, automation execution

## MVP Ladder

### MVP 0: Foundation

- monorepo scaffold
- local and staging runtime
- project model
- campaign model
- lead import
- provider and secret settings skeleton
- status model
- no live calling yet
- must be usable end-to-end for local operator setup, navigation, and core data entry

### MVP 1: Core product

- Telnyx outbound integration
- OpenAI Realtime/SIP agent runtime
- campaign dialing engine
- callback and follow-up
- DNC and calling windows
- Agent Studio
- B2B and B2C setup
- baseline workflow rules
- baseline QA and reports
- must complete a real outbound dry-run or live-safe voice path, not just surface configuration screens

### MVP 2: Hardening

- provider diagnostics
- full audit coverage
- deeper workflow automation
- version diffs
- tablet optimization
- more complete observability

### MVP 3+: Expansion

- CRM adapters
- multilingual support
- live handoff
- self-service portal
- supervisor and optimization agents

## Phase Breakdown

### Phase 0: Foundation

**Outcome:** the repo, runtime, data model skeleton, and operator shell exist and can support immediate product work.

**Detailed execution plan:** `docs/superpowers/plans/2026-06-07-voice-sales-os-phase-0-foundation.md`

### Phase 1: Voice Core

**Outcome:** real outbound calls flow from campaign queue to Telnyx to OpenAI Realtime/SIP, with normalized call states and persisted outcomes.

**Major work areas:**

- Telnyx provider settings and validation
- secret vault enforcement
- voice gateway process
- call session and attempt models
- OpenAI agent runtime adapter
- baseline guardrails and tool permissions

### Phase 2: Campaign Core

**Outcome:** campaigns can be scheduled, launched, throttled, retried, and paused across supported markets with safe budgets and rules.

**Major work areas:**

- queue orchestration
- calling windows by market
- spend and channel limit enforcement
- callback rules
- DNC propagation
- campaign dashboards

### Phase 3: B2B Layer

**Outcome:** B2B direct sales closing runs on top of the shared core with its own data fields, flows, and reviews.

**Major work areas:**

- company/contact lead fields
- decision-maker logic
- demo / offer / close outcomes
- B2B objection libraries
- B2B prompt and playbook controls

### Phase 4: B2C Layer

**Outcome:** B2C direct sales closing runs in the same platform with consumer-specific consent, offer, and callback rules.

**Major work areas:**

- B2C consent and opt-out visibility
- offer and close outcomes
- consumer objection libraries
- B2C prompt and playbook controls

### Phase 5: QA / Reports / Ops

**Outcome:** operators can review quality, inspect transcripts, manage alerts, and export auditable reports.

**Major work areas:**

- QA review center
- report widgets and exports
- event timeline and audit surfacing
- alerting and operator diagnostics

### Phase 6: Production Hardening

**Outcome:** operationally credible production readiness with guardrails around secrets, recovery, compliance, and observability.

**Major work areas:**

- backup and restore
- runbooks
- SLOs and alert routing
- delivery and rollback discipline
- audit trail completeness

### Phase 7: Expansion

**Outcome:** the platform is ready for integrations and broader operator sophistication.

**Major work areas:**

- CRM adapter layer
- multilingual packs
- live handoff
- self-service surfaces
- advanced analytics and supervisors

## Required Docs and Runbooks by Phase

### Docs

- `docs/adrs/0001-monorepo-and-runtime.md`
- `docs/adrs/0002-provider-event-normalization.md`
- `docs/adrs/0003-workflow-engine-boundaries.md`
- `docs/runbooks/local-development.md`
- `docs/runbooks/staging-deploy.md`
- `docs/runbooks/telnyx-operations.md`
- `docs/runbooks/secret-rotation.md`
- `docs/runbooks/campaign-launch.md`
- `docs/runbooks/incident-response.md`
- `docs/runbooks/backup-restore.md`

### Production controls

- typed environment schemas
- health endpoints
- migration discipline
- queue dead-letter handling
- idempotent webhooks
- export and audit retention policy

## Program-Level Risks

- `Generate Agent from Video` is strategically useful but may consume disproportionate build effort if it includes transcription, analysis, and draft generation in MVP 1.
- Telnyx event variability must be normalized before UI and workflows depend on it.
- OpenAI Realtime/SIP integration details should remain behind a dedicated adapter boundary to avoid scattering provider-specific assumptions.
- B2B and B2C differences must remain declarative where possible or the shared core will fork in practice.

## Program-Level Exit Criteria

- MVP 0 is complete and reviewed before Phase 1 build starts.
- Voice Core and Campaign Core both pass dry-run, staging, and smoke scenarios before B2B/B2C work scales.
- Production hardening is complete before any claim of production readiness.
- Every phase MVP must be demonstrably usable at the end of the phase with fresh verification evidence.
- Placeholder-only UI or disconnected setup screens do not satisfy phase completion.
- Visible settings and controls count toward phase completion only when they are fully wired to the phase-owned backend and runtime behavior.
