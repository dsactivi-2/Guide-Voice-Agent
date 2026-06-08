import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lintRuntimeProfileFiles } from "../apps/voice-gateway/src/runtime-profile-lint.js";

async function main() {
  const profile = process.argv[2] ?? "default";
  const sharedEnvFile = ".env";
  const report = lintRuntimeProfileFiles({
    profile,
    sharedEnvFile
  });

  const reportsDir = join(process.cwd(), "reports", "runtime-profile-lints");
  mkdirSync(reportsDir, { recursive: true });
  const now = new Date().toISOString();
  const reportPath = join(reportsDir, `${now.replaceAll(":", "-")}.json`);
  writeFileSync(reportPath, JSON.stringify({ profile, ...report }, null, 2));

  process.stdout.write(
    [
      `[${now}] RUNTIME_PROFILE_LINT ${report.overall}`,
      `profile=${profile}`,
      `shared_env=${sharedEnvFile}`,
      `profile_env=${report.profileEnvFile}`,
      ...report.checks.map((item) => `[${item.level}] ${item.id} :: ${item.message}`),
      `report_path=${reportPath}`
    ].join("\n") + "\n"
  );

  if (report.overall === "FAIL") {
    process.exitCode = 2;
  }
}

void main().catch((error) => {
  const message = error instanceof Error ? error.message : "runtime_profile_lint_failed";
  process.stderr.write(`[${new Date().toISOString()}] RUNTIME_PROFILE_LINT FAIL\n[FAIL] script.execution :: ${message}\n`);
  process.exitCode = 1;
});
