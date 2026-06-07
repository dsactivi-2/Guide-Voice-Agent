# VoiceSales OS Phase 0 Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the initial production-grade foundation for VoiceSales OS so later voice, campaign, and sales features can land on a stable monorepo, runtime, and data model.

**Architecture:** Use a modular monorepo with separate deployable processes for `web`, `api`, `voice-gateway`, and `workers`, but keep the product domain unified through shared packages. Favor typed configuration, normalized domain boundaries, and local reproducibility from day one.

**Tech Stack:** TypeScript, pnpm, Turborepo, Next.js, Fastify, PostgreSQL, Redis, Prisma, BullMQ, Docker Compose, Vitest, Playwright, Zod, OpenTelemetry.

---

## Planned File Structure

- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `turbo.json`
- Create: `tsconfig.base.json`
- Create: `.editorconfig`
- Create: `.env.example`
- Create: `.github/workflows/ci.yml`
- Create: `infra/docker-compose.yml`
- Create: `apps/web/package.json`
- Create: `apps/web/src/app/layout.tsx`
- Create: `apps/web/src/app/page.tsx`
- Create: `apps/web/src/app/projects/page.tsx`
- Create: `apps/web/src/app/campaigns/page.tsx`
- Create: `apps/api/package.json`
- Create: `apps/api/src/index.ts`
- Create: `apps/api/src/routes/health.ts`
- Create: `apps/api/src/routes/projects.ts`
- Create: `apps/api/src/routes/campaigns.ts`
- Create: `apps/voice-gateway/package.json`
- Create: `apps/voice-gateway/src/index.ts`
- Create: `apps/workers/package.json`
- Create: `apps/workers/src/index.ts`
- Create: `packages/config/package.json`
- Create: `packages/config/src/env.ts`
- Create: `packages/domain/package.json`
- Create: `packages/domain/src/projects.ts`
- Create: `packages/domain/src/campaigns.ts`
- Create: `packages/domain/src/leads.ts`
- Create: `packages/db/package.json`
- Create: `packages/db/prisma/schema.prisma`
- Create: `packages/db/src/client.ts`
- Create: `packages/testing/package.json`
- Create: `packages/testing/src/factories.ts`
- Create: `tests/api/health.test.ts`
- Create: `tests/api/projects.test.ts`
- Create: `tests/api/campaigns.test.ts`
- Create: `tests/web/navigation.spec.ts`
- Create: `docs/runbooks/local-development.md`
- Create: `docs/runbooks/staging-deploy.md`
- Create: `docs/adrs/0001-monorepo-and-runtime.md`

## Task 1: Scaffold the monorepo and toolchain

**Files:**
- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `turbo.json`
- Create: `tsconfig.base.json`
- Create: `.editorconfig`

- [ ] **Step 1: Write the failing workspace smoke check**

```ts
// tests/api/health.test.ts
import { describe, expect, it } from "vitest";

describe("workspace bootstrap", () => {
  it("exposes a root package name", async () => {
    const pkg = await import("../../package.json");
    expect(pkg.name).toBe("voice-sales-os");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest tests/api/health.test.ts`
Expected: FAIL with missing `package.json` or unresolved file import.

- [ ] **Step 3: Write minimal workspace files**

```json
// package.json
{
  "name": "voice-sales-os",
  "private": true,
  "packageManager": "pnpm@10.0.0",
  "scripts": {
    "build": "turbo build",
    "dev": "turbo dev",
    "lint": "turbo lint",
    "test": "turbo test"
  }
}
```

```yaml
# pnpm-workspace.yaml
packages:
  - apps/*
  - packages/*
  - tests/*
```

```json
// turbo.json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**", ".next/**"]
    },
    "dev": {
      "cache": false,
      "persistent": true
    },
    "lint": {},
    "test": {
      "dependsOn": ["^test"],
      "outputs": []
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest tests/api/health.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add package.json pnpm-workspace.yaml turbo.json tsconfig.base.json .editorconfig tests/api/health.test.ts
git commit -m "chore: scaffold monorepo workspace"
```

## Task 2: Add local runtime dependencies and environment validation

**Files:**
- Create: `infra/docker-compose.yml`
- Create: `.env.example`
- Create: `packages/config/src/env.ts`

- [ ] **Step 1: Write the failing config validation test**

```ts
// tests/api/projects.test.ts
import { describe, expect, it } from "vitest";
import { envSchema } from "../../packages/config/src/env";

describe("environment schema", () => {
  it("requires core runtime variables", () => {
    const result = envSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest tests/api/projects.test.ts`
Expected: FAIL because `packages/config/src/env.ts` does not exist.

- [ ] **Step 3: Add environment schema and local runtime**

```ts
// packages/config/src/env.ts
import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  OPENAI_API_KEY: z.string().min(1),
  TELNYX_API_KEY: z.string().min(1)
});
```

```yaml
# infra/docker-compose.yml
services:
  postgres:
    image: postgres:16
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: voice_sales_os
    ports:
      - "5432:5432"
  redis:
    image: redis:7
    ports:
      - "6379:6379"
```

```env
# .env.example
NODE_ENV=development
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/voice_sales_os
REDIS_URL=redis://localhost:6379
OPENAI_API_KEY=replace-me
TELNYX_API_KEY=replace-me
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest tests/api/projects.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add infra/docker-compose.yml .env.example packages/config/src/env.ts tests/api/projects.test.ts
git commit -m "feat: add local runtime config and env schema"
```

## Task 3: Define the initial database schema for the shared core

**Files:**
- Create: `packages/db/prisma/schema.prisma`
- Create: `packages/db/src/client.ts`
- Create: `packages/domain/src/projects.ts`
- Create: `packages/domain/src/campaigns.ts`
- Create: `packages/domain/src/leads.ts`

- [ ] **Step 1: Write the failing domain shape test**

```ts
// tests/api/campaigns.test.ts
import { describe, expect, it } from "vitest";
import { projectSchema } from "../../packages/domain/src/projects";
import { campaignSchema } from "../../packages/domain/src/campaigns";

describe("shared core domain schemas", () => {
  it("supports project and campaign creation payloads", () => {
    expect(projectSchema.parse({ name: "Project Alpha", defaultMarket: "DE" }).name).toBe("Project Alpha");
    expect(campaignSchema.parse({ name: "Close DE Q1", flowType: "b2b_closing" }).flowType).toBe("b2b_closing");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest tests/api/campaigns.test.ts`
Expected: FAIL because domain files do not exist.

- [ ] **Step 3: Add the initial domain and Prisma schema**

```prisma
// packages/db/prisma/schema.prisma
model Project {
  id            String     @id @default(cuid())
  name          String
  defaultMarket String
  campaigns     Campaign[]
  createdAt     DateTime   @default(now())
}

model Campaign {
  id        String   @id @default(cuid())
  projectId String
  name      String
  flowType  String
  status    String   @default("draft")
  project   Project  @relation(fields: [projectId], references: [id])
  leads     Lead[]
  createdAt DateTime @default(now())
}

model Lead {
  id         String   @id @default(cuid())
  campaignId String
  phone      String
  market     String
  status     String   @default("new")
  campaign   Campaign @relation(fields: [campaignId], references: [id])
  createdAt  DateTime @default(now())
}
```

```ts
// packages/domain/src/projects.ts
import { z } from "zod";

export const projectSchema = z.object({
  name: z.string().min(1),
  defaultMarket: z.enum(["DE", "AT", "CH", "BA", "RS", "HR"])
});
```

```ts
// packages/domain/src/campaigns.ts
import { z } from "zod";

export const campaignSchema = z.object({
  name: z.string().min(1),
  flowType: z.enum(["b2b_closing", "b2c_closing"])
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest tests/api/campaigns.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/db/prisma/schema.prisma packages/db/src/client.ts packages/domain/src/projects.ts packages/domain/src/campaigns.ts packages/domain/src/leads.ts tests/api/campaigns.test.ts
git commit -m "feat: define shared core data model"
```

## Task 4: Build the API skeleton for health, projects, and campaigns

**Files:**
- Create: `apps/api/src/index.ts`
- Create: `apps/api/src/routes/health.ts`
- Create: `apps/api/src/routes/projects.ts`
- Create: `apps/api/src/routes/campaigns.ts`

- [ ] **Step 1: Write the failing API contract test**

```ts
// tests/api/health.test.ts
import { describe, expect, it } from "vitest";

describe("api skeleton", () => {
  it("exports a buildServer factory", async () => {
    const mod = await import("../../apps/api/src/index");
    expect(typeof mod.buildServer).toBe("function");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest tests/api/health.test.ts`
Expected: FAIL because `apps/api/src/index.ts` does not exist.

- [ ] **Step 3: Implement the API skeleton**

```ts
// apps/api/src/index.ts
import Fastify from "fastify";
import { healthRoutes } from "./routes/health";
import { projectRoutes } from "./routes/projects";
import { campaignRoutes } from "./routes/campaigns";

export function buildServer() {
  const app = Fastify();
  app.register(healthRoutes, { prefix: "/health" });
  app.register(projectRoutes, { prefix: "/projects" });
  app.register(campaignRoutes, { prefix: "/campaigns" });
  return app;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest tests/api/health.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/index.ts apps/api/src/routes/health.ts apps/api/src/routes/projects.ts apps/api/src/routes/campaigns.ts tests/api/health.test.ts
git commit -m "feat: add api skeleton"
```

## Task 5: Build the operator web shell and primary navigation

**Files:**
- Create: `apps/web/src/app/layout.tsx`
- Create: `apps/web/src/app/page.tsx`
- Create: `apps/web/src/app/projects/page.tsx`
- Create: `apps/web/src/app/campaigns/page.tsx`
- Test: `tests/web/navigation.spec.ts`

- [ ] **Step 1: Write the failing UI smoke test**

```ts
// tests/web/navigation.spec.ts
import { test, expect } from "@playwright/test";

test("operator shell exposes primary navigation", async ({ page }) => {
  await page.goto("http://127.0.0.1:3000");
  await expect(page.getByText("Dashboard")).toBeVisible();
  await expect(page.getByText("Projects")).toBeVisible();
  await expect(page.getByText("Campaigns")).toBeVisible();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm playwright test tests/web/navigation.spec.ts`
Expected: FAIL because the web app does not exist or does not start.

- [ ] **Step 3: Implement the shell**

```tsx
// apps/web/src/app/layout.tsx
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <aside>
          <nav>
            <a href="/">Dashboard</a>
            <a href="/projects">Projects</a>
            <a href="/campaigns">Campaigns</a>
            <a href="/leads">Leads</a>
            <a href="/calls">Calls</a>
            <a href="/agent-studio">Agent Studio</a>
            <a href="/qa">QA / Review</a>
            <a href="/reports">Reports</a>
            <a href="/compliance">Compliance</a>
            <a href="/settings">Settings</a>
          </nav>
        </aside>
        <main>{children}</main>
      </body>
    </html>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm playwright test tests/web/navigation.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/layout.tsx apps/web/src/app/page.tsx apps/web/src/app/projects/page.tsx apps/web/src/app/campaigns/page.tsx tests/web/navigation.spec.ts
git commit -m "feat: add operator web shell"
```

## Task 6: Add runbooks, ADRs, and CI skeleton

**Files:**
- Create: `.github/workflows/ci.yml`
- Create: `docs/runbooks/local-development.md`
- Create: `docs/runbooks/staging-deploy.md`
- Create: `docs/adrs/0001-monorepo-and-runtime.md`

- [ ] **Step 1: Write the failing documentation presence test**

```ts
// tests/api/projects.test.ts
import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";

describe("operational docs", () => {
  it("includes the required phase 0 runbooks and ADR", () => {
    expect(existsSync("docs/runbooks/local-development.md")).toBe(true);
    expect(existsSync("docs/runbooks/staging-deploy.md")).toBe(true);
    expect(existsSync("docs/adrs/0001-monorepo-and-runtime.md")).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest tests/api/projects.test.ts`
Expected: FAIL because the runbook and ADR files do not exist.

- [ ] **Step 3: Add the docs and CI skeleton**

```yaml
# .github/workflows/ci.yml
name: ci
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 10
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm test
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest tests/api/projects.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add .github/workflows/ci.yml docs/runbooks/local-development.md docs/runbooks/staging-deploy.md docs/adrs/0001-monorepo-and-runtime.md tests/api/projects.test.ts
git commit -m "docs: add phase 0 runbooks and adr"
```

## Self-Review

### Spec coverage

- Shared core foundation: covered
- runtime and local reproducibility: covered
- provider and secret setup skeleton: covered
- project, campaign, and lead core entities: covered
- operator shell: covered
- CI and docs discipline: covered

### Placeholder scan

- no unresolved placeholder markers remain
- no unresolved task references remain

### Type consistency

- `flowType` consistently uses `b2b_closing` / `b2c_closing`
- market enums consistently use `DE`, `AT`, `CH`, `BA`, `RS`, `HR`

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-06-07-voice-sales-os-phase-0-foundation.md`. Two execution options:

**1. Subagent-Driven (recommended)** - I dispatch a fresh subagent per task, review between tasks, fast iteration

**2. Inline Execution** - Execute tasks in this session using executing-plans, batch execution with checkpoints

**Which approach?**
