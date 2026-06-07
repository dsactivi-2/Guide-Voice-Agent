# VoiceSales OS Design

**Date:** 2026-06-07  
**Status:** Draft for review  
**Scope:** Internal single-tenant outbound voice sales platform with multi-project support

## Goal

Build a production-ready internal platform for AI-driven outbound calling campaigns on top of Telnyx and OpenAI Realtime/SIP. The platform must support both `B2B direct sales / closing` and `B2C direct sales / closing` on a shared operational core, with German as the first supported language.

## Product Boundaries

### In scope

- Internal single-tenant platform
- Multiple projects within one operator environment
- Telnyx-based telephony and outbound routing
- OpenAI Realtime/SIP voice agent runtime
- Shared campaign, lead, call, QA, reporting, compliance, and settings platform
- Separate `B2B` and `B2C` flow layers built on the same core
- Fully automated MVP 1 with callback and follow-up
- CSV/XLSX import and export
- Provider, secret, workflow, webhook, and agent administration
- Agent creation from video as a studio workflow

### Out of scope for MVP 1

- CRM integrations
- Live human handoff / live call takeover
- Non-German production language support
- Multi-tenant SaaS

## Target Markets

- Germany
- Austria
- Switzerland
- Bosnia and Herzegovina
- Serbia
- Croatia

These markets drive calling-window logic, compliance visibility, project configuration, and market-level reporting.

## Design Direction

### Primary direction

`Modern Minimal / Tech-Utility`, inspired by products such as Datadog, GitHub, and Cloudflare Dashboard.

### Design intent

- Light theme as the primary workspace
- High information density without losing hierarchy
- Tables, queues, panels, timelines, and operational detail as first-class UI patterns
- Serious, neutral visual language with a strong blue accent
- No generic AI styling, no violet-heavy palette, no playful startup aesthetics
- Desktop-first, responsive for tablet, reduced mobile access

## Architecture Model

The platform is designed as a shared core with specialized sales layers:

1. Shared Core
   - projects
   - campaigns
   - leads
   - calls
   - outcomes
   - QA
   - compliance
   - reporting
   - settings

2. Voice Core
   - Telnyx provider integration
   - SIP and outbound voice profile management
   - OpenAI Realtime/SIP runtime
   - tool execution
   - guardrails
   - normalized event processing

3. Sales Layers
   - `flow_type = b2b_closing`
   - `flow_type = b2c_closing`

4. Platform Services
   - workflows and automations
   - secrets and provider configuration
   - webhooks and API connections
   - audit and operational diagnostics

## Information Architecture

### Main navigation

- Dashboard
- Projects
- Campaigns
- Leads
- Calls
- Agent Studio
- QA / Review
- Reports
- Compliance
- Settings

### Settings / Admin structure

- General Settings
- Projects & Markets
- Telephony / Providers
- API Keys & Secrets
- Agent Settings
- Workflows & Automations
- API / Webhooks / Integrations
- Compliance Policies
- Audit & Access
- Exports & Storage

### Agent Studio structure

- Agent Builder
- Generate Agent from Video
- Prompt
- Voice & Persona
- Tools
- Guardrails
- Sales Playbooks
- Test Console
- Version History

## Screen Inventory

### Core screens

- Global Dashboard
- Project List
- Project Detail
- Campaign List
- Campaign Detail
- Campaign Builder
- Lead List
- Lead Detail
- Call History
- Call Detail
- QA Review Center
- Reports / KPI
- Compliance Center
- Settings / Admin

### Agent and sales screens

- Agent Studio
- Agent Settings Detail
- B2B Flow Setup
- B2C Flow Setup
- Generate Agent from Video
- Agent Test Console

### Platform operations screens

- Provider Settings
- Telephony Setup
- API Key / Secret Vault
- Workflow Builder
- API / Webhook Connections
- Provider Health / Diagnostics
- System Audit / Change Log

## Critical User Flows

### Project and campaign setup

1. Create a project
2. Select markets
3. Configure telephony assignment
4. Define campaign type
5. Choose `B2B` or `B2C` flow
6. Import leads
7. Set calling windows
8. Define retry rules
9. Assign an agent version
10. Launch or schedule campaign

### Agent setup

1. Open Agent Studio
2. Create or duplicate an agent
3. Configure prompt, voice, persona, tools, guardrails
4. Configure outcome schema
5. Test via Agent Test Console
6. Approve and activate a version

### Generate agent from video

1. Upload or link a video
2. Transcribe source content
3. Extract speaking style, claims, objections, CTA structure
4. Generate persona, prompt, and flow draft
5. Review generated draft
6. Save as a new agent or version

### Telephony and provider setup

1. Connect Telnyx provider
2. Validate API key
3. Configure SIP connection
4. Configure outbound voice profiles
5. Set channel and spend limits
6. Configure routing and recording defaults
7. Run provider health validation

### Secrets and API management

1. Add OpenAI API key
2. Add Telnyx API key
3. Add webhook secrets
4. Link credentials to projects or environments
5. Validate, rotate, and audit usage

### Workflow and automation setup

1. Open workflow builder
2. Choose trigger condition
3. Define action
4. Validate ordering and scope
5. Activate rule

## Component System

### Core components

- status chips
- dense operational tables
- side panels
- timeline / audit streams
- KPI bars with sparklines
- filters and bulk actions
- alert banners and toasts

### Specialized components

- transcript viewer with objection highlighting
- rule builder
- import wizard with validation states
- secret input fields with masking and rotation
- provider connection cards
- health status panels
- webhook event inspector
- persona panel and voice selector
- video upload and analysis progress
- generated agent review diff
- environment status banner
- credential dependency matrix

## Data and UI State Model

### Lead states

- New
- Valid
- DNC
- Blocked
- Callback
- Converted
- Failed

### Call states

- Queued
- Dialing
- Connected
- Voicemail
- NoAnswer
- Completed
- Error

### Campaign states

- Draft
- Scheduled
- Running
- Paused
- Completed
- Stopped

### Outcome states

- Interested
- Demo booked
- Offer sent
- Closed Won
- Closed Lost
- Callback
- Objection
- Not Interested

### Provider and platform states

- Provider: Connected, Degraded, Disconnected, Invalid Config
- Secret: Valid, Missing, Invalid, Expiring, Rotated
- Agent Version: Draft, Tested, Approved, Active, Archived
- Workflow: Draft, Active, Paused, Failed
- Video-to-Agent: Uploaded, Transcribing, Analyzing, Draft Generated, Needs Review, Approved

### Flow separation model

`B2B` and `B2C` are separated through `flow_type` on the shared core. Each flow type may define:

- custom fields
- prompt blocks
- objection libraries
- outcome mappings
- automations

## Annotated Screen Concepts

### 1. Global Dashboard

- KPI header: calls today, conversion rate, cost per call, active campaigns
- queue and campaign health
- alerts
- latest calls
- market performance
- primary action: start or resume campaign

### 2. Project List and Detail

- list by project name, markets, active campaigns, lead volume, conversion, status
- detail with project metadata, linked campaigns, current agent version

### 3. Campaign List and Detail

- filters by status, market, project, flow type
- list by campaign name, type, lead count, dial rate, conversion, cost
- live queue and controls in detail view

### 4. Campaign Builder

- target audience
- calling windows
- retry rules
- B2B/B2C flow assignment
- agent version selection

### 5. Lead List

- dense table with company/person, phone, market, status, last action, score
- bulk actions: import, export, add DNC, set callback

### 6. Call Detail

- transcript pane
- event timeline
- outcome editor
- callback action
- QA score

### 7. Agent Studio

- prompt editor
- guardrail list
- tool configuration
- version history
- test-call / simulation controls
- second entry point: `Generate from Video`

### 8. B2B Flow Setup

- decision-maker status
- demo / appointment / offer / close logic
- objections and rebuttal structure

### 9. B2C Flow Setup

- consent and opt-out visibility
- offer structure
- callback and follow-up rules
- objection patterns

### 10. QA Review Center

- call review queue
- transcript review
- qualitative scoring
- bulk approve / reject

### 11. Compliance Center

- DNC list
- market calling windows
- blocked leads
- audit trail

### 12. Reports

- KPI widgets
- date filters
- market comparisons
- CSV / XLSX / PDF export

### 13. Provider Settings

- provider table or cards
- health, last check, assigned projects, numbers, spend state, recent failures

### 14. Telephony Setup

- Telnyx API key status
- SIP connection
- outbound voice profiles
- channel limits
- spend limits
- recording and routing defaults

### 15. API Key / Secret Vault

- masked credentials
- environment and project association
- rotation date
- validation status
- usage references

### 16. Agent Settings Detail

- name, role, language, objective, tone, voice
- max response length
- tool permissions
- outcome schema
- active version and test status

### 17. Workflow Builder

- trigger condition to action mapping
- visual or tabular rules

### 18. API / Webhook Connections

- endpoint URL
- auth type
- headers
- enabled events
- delivery history
- retry log

### 19. Generate Agent from Video

- upload or URL input
- transcription
- style and objection analysis
- persona, prompt, and flow draft generation
- convert to new agent

### 20. Agent Test Console

- text simulation
- tool-call preview
- guardrail testing
- German sample-call preview
- version comparison

## Responsive Rules

- Desktop `>= 1280px`: full information density
- Tablet `768px - 1279px`: collapsible sidebar, horizontal table scroll, panels as modals
- Mobile `< 768px`: reduced visibility, no complex builder workflows

## MVP Ladder

### MVP delivery rule

Each phase MVP must be fully functional within its intended scope at the end of the phase.
That means:

- the main operator path for that phase works end-to-end
- screens are actionable, not only descriptive
- forms, buttons, and state changes are wired to real phase-appropriate behavior
- the delivered flow is testable in the running product
- visible settings are connected to their real target path for that phase
- no configuration field appears in the MVP unless it already changes storage, execution, routing, reporting, or runtime behavior

Placeholder screens, static cards, and disconnected builders are acceptable only as temporary implementation steps inside a phase, never as the final phase outcome.

### MVP 0 - Foundation

- project management
- campaign management
- lead import
- base status system
- provider settings
- API key / secret vault
- basic telephony setup
- basic agent settings

### MVP 1 - Core product

- full Agent Studio
- B2B and B2C flow setup
- calling windows
- retry rules
- outcome editing
- callback / follow-up
- DNC
- baseline workflow builder
- baseline API / webhook connections
- Agent Test Console

### MVP 2 - Expansion

- advanced secret rotation
- provider diagnostics
- expanded workflow automation
- deeper API / webhook logs
- full audit completeness
- agent version diffs
- tablet optimization

## Production Constraints

- queue-based orchestration
- idempotent webhook handling
- normalized provider events
- asynchronous workflow execution
- audit coverage for operator and system changes
- export support: CSV, XLSX, PDF
- conservative first-scale target: 20-50 concurrent calls per project, 100-200 platform-wide

## Open Risks

- `Generate Agent from Video` is product-relevant but operationally broad; if delivery pressure rises, move generation to MVP 2 while keeping the studio slot reserved in MVP 1.
- Telnyx event normalization must be completed before building call detail, audit, and workflow logic on top.
- Guardrail scope must be explicit before test console behavior is finalized.
- Export and audit depth need product sign-off before production launch criteria are frozen.

## Review Notes

- No CRM integration in MVP 1
- No live handoff in MVP 1
- German only in MVP 1
- Internal single-tenant architecture with multiple projects
