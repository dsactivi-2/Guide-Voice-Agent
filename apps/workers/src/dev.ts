import { describeWorkerRuntime, startWorkerRuntime } from "./index.js";

async function main() {
  const runtime = await startWorkerRuntime();
  console.log(JSON.stringify({
    ...describeWorkerRuntime(),
    active: Boolean(runtime)
  }));

  if (!runtime) {
    setInterval(() => undefined, 60_000);
  }
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
