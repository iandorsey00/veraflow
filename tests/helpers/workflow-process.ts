import { chromium } from "playwright";
import { BrowserDestination } from "../../src/workflow/destination";
import { WorkflowDatabase } from "../../src/workflow/store";
import { WorkflowWorker } from "../../src/workflow/worker";

const [folder, endpoint] = process.argv.slice(2);
// The test controller owns Chromium so it can reap it even after killing this worker.
chromium.launch = () => chromium.connect(endpoint);
const db = new WorkflowDatabase(folder);
const worker = new WorkflowWorker(
  db,
  undefined,
  new BrowserDestination({ headless: true }),
  (code) => console.error(code),
  50,
);
const stop = new AbortController();
process.on("message", (message) => {
  if (message === "stop") stop.abort();
});
try {
  await worker.start();
  process.send?.("ready");
  await worker.run(stop.signal);
} finally {
  await worker.close();
  db.close();
  process.disconnect?.();
}
