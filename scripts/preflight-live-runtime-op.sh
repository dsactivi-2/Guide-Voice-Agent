#!/usr/bin/env bash
set -euo pipefail

profile="${1:-default}"

if [[ "$profile" == "default" ]]; then
  env_file=".env.1password"
else
  env_file=".env.1password.${profile}"
fi

if [[ ! -f "$env_file" ]]; then
  echo "Missing 1Password env file: $env_file" >&2
  echo "Create it from .env.1password.example or .env.1password.project.example" >&2
  exit 1
fi

if ! command -v op >/dev/null 2>&1; then
  echo "1Password CLI 'op' is not installed or not on PATH." >&2
  exit 1
fi

if ! op whoami >/dev/null 2>&1; then
  echo "1Password CLI is not signed in. Run 'op signin' or unlock the desktop app integration first." >&2
  exit 1
fi

exec op run --env-file="$env_file" -- node - <<'EOF'
const fs = require("node:fs");
const path = require("node:path");

function hasValue(value) {
  return Boolean(value && String(value).trim());
}

const startedAt = new Date().toISOString();
const checks = [
  ["openai.api-key", hasValue(process.env.OPENAI_API_KEY), "OPENAI_API_KEY"],
  ["openai.webhook-secret", hasValue(process.env.OPENAI_WEBHOOK_SECRET), "OPENAI_WEBHOOK_SECRET"],
  ["openai.project-id", hasValue(process.env.OPENAI_PROJECT_ID), "OPENAI_PROJECT_ID", true],
  ["telnyx.api-key", hasValue(process.env.TELNYX_API_KEY), "TELNYX_API_KEY"],
  ["telnyx.public-key", hasValue(process.env.TELNYX_PUBLIC_KEY), "TELNYX_PUBLIC_KEY"],
  ["telnyx.connection-id", hasValue(process.env.TELNYX_CONNECTION_ID), "TELNYX_CONNECTION_ID"],
  ["telnyx.outbound-voice-profile-id", hasValue(process.env.TELNYX_OUTBOUND_VOICE_PROFILE_ID), "TELNYX_OUTBOUND_VOICE_PROFILE_ID"],
  ["telnyx.default-caller-number", hasValue(process.env.TELNYX_DEFAULT_CALLER_NUMBER), "TELNYX_DEFAULT_CALLER_NUMBER"]
].map(([id, ok, key, warnOnly]) => ({
  id,
  level: ok ? "PASS" : warnOnly ? "WARN" : "FAIL",
  message: ok
    ? `${key} is configured.`
    : warnOnly
      ? `${key} is missing. SIP endpoint generation is not fully pinned.`
      : `${key} is missing.`
}));

const overall = checks.some((item) => item.level === "FAIL")
  ? "FAIL"
  : checks.some((item) => item.level === "WARN")
    ? "WARN"
    : "PASS";
const finishedAt = new Date().toISOString();
const report = { startedAt, finishedAt, overall, checks };
const reportsDir = path.join(process.cwd(), "reports", "runtime-preflights");
fs.mkdirSync(reportsDir, { recursive: true });
const reportPath = path.join(reportsDir, `${finishedAt.replaceAll(":", "-")}.json`);
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

console.log(`[${finishedAt}] LIVE_RUNTIME_PREFLIGHT ${overall}`);
for (const item of checks) {
  console.log(`[${item.level}] ${item.id} :: ${item.message}`);
}
console.log(`report_path=${reportPath}`);

if (overall === "FAIL") {
  process.exit(2);
}
EOF
