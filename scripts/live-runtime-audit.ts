import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runLiveRuntimeAudit } from "../apps/voice-gateway/src/live-runtime-audit.js";

function nowStamp() {
  return new Date().toISOString();
}

async function main() {
  const report = await runLiveRuntimeAudit(process.env);

  const reportsDir = join(process.cwd(), "reports", "runtime-audits");
  await mkdir(reportsDir, { recursive: true });
  const reportPath = join(reportsDir, `${report.finishedAt.replaceAll(":", "-")}.json`);
  await writeFile(reportPath, JSON.stringify(report, null, 2));

  process.stdout.write(
    [
      `[${report.finishedAt}] LIVE_RUNTIME_AUDIT ${report.overall}`,
      ...report.checks.map((item) => `[${item.level}] ${item.id} :: ${item.message}`),
      `report_path=${reportPath}`
    ].join("\n") + "\n"
  );
}

void main().catch((error) => {
  const message = error instanceof Error ? error.message : "runtime_audit_failed";
  process.stderr.write(`[${nowStamp()}] LIVE_RUNTIME_AUDIT FAIL\n[FAIL] script.execution :: ${message}\n`);
  process.exitCode = 1;
});
