export { simulateDryRunCall } from "./dry-run-call.js";

export function describeWorkerRuntime() {
  return {
    service: "workers",
    status: "bootstrapped"
  };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1])) {
  console.log(JSON.stringify(describeWorkerRuntime()));
}
