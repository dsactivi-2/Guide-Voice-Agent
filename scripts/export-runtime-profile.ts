import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { exportRuntimeProfileToFiles } from "../apps/api/src/runtime-profile-sync.js";
import { getDefaultSettingsStore } from "../apps/api/src/store/settings-store.js";

async function main() {
  const profile = process.argv[2] ?? "default";
  const settingsStore = getDefaultSettingsStore();
  const result = await exportRuntimeProfileToFiles(settingsStore, {
    profile,
    sharedEnvFile: ".env"
  });

  const reportsDir = join(process.cwd(), "reports", "runtime-profile-exports");
  mkdirSync(reportsDir, { recursive: true });
  const now = new Date().toISOString();
  const reportPath = join(reportsDir, `${now.replaceAll(":", "-")}.json`);
  writeFileSync(reportPath, JSON.stringify(result, null, 2));

  process.stdout.write(
    [
      `[${now}] RUNTIME_PROFILE_EXPORT ${result.status.toUpperCase()}`,
      `profile=${profile}`,
      `shared_env=${result.sharedEnvFile}`,
      `profile_env=${result.profileEnvFile}`,
      `exported_secrets=${result.exportedSecrets.join(",") || "none"}`,
      `skipped_secrets=${result.skippedSecrets.join(",") || "none"}`,
      `exported_runtime_fields=${result.exportedRuntimeFields.join(",") || "none"}`,
      `missing_runtime_fields=${result.missingRuntimeFields.join(",") || "none"}`,
      result.message,
      `report_path=${reportPath}`
    ].join("\n") + "\n"
  );

  if (result.status !== "exported") {
    process.exitCode = 2;
    return;
  }

  if (result.missingRuntimeFields.length > 0) {
    process.exitCode = 2;
  }
}

void main().catch((error) => {
  const message = error instanceof Error ? error.message : "runtime_profile_export_failed";
  process.stderr.write(
    `[${new Date().toISOString()}] RUNTIME_PROFILE_EXPORT FAIL\n[FAIL] script.execution :: ${message}\n`
  );
  process.exitCode = 1;
});
