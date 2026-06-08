import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runLiveRuntimePreflight } from "../apps/voice-gateway/src/live-runtime-preflight.js";

function nowStamp() {
  return new Date().toISOString();
}

async function main() {
  const report = runLiveRuntimePreflight(process.env);

  const reportsDir = join(process.cwd(), "reports", "runtime-preflights");
  await mkdir(reportsDir, { recursive: true });
  const reportPath = join(reportsDir, `${report.finishedAt.replaceAll(":", "-")}.json`);
  await writeFile(reportPath, JSON.stringify(report, null, 2));

  process.stdout.write(
    [
      `[${report.finishedAt}] LIVE_RUNTIME_PREFLIGHT ${report.overall}`,
      ...report.checks.map((item) => `[${item.level}] ${item.id} :: ${item.message}`),
      `report_path=${reportPath}`
    ].join("\n") + "\n"
  );

  if (report.overall === "FAIL") {
    process.exitCode = 2;
  }
}

void main().catch((error) => {
  const message = error instanceof Error ? error.message : "runtime_preflight_failed";
  process.stderr.write(`[${nowStamp()}] LIVE_RUNTIME_PREFLIGHT FAIL\n[FAIL] script.execution :: ${message}\n`);
  process.exitCode = 1;
});
