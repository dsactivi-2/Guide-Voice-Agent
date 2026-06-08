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

exec env RUNTIME_PROFILE_SYNC_NAME="$profile" op run --env-file="$env_file" -- pnpm dev:control-plane
