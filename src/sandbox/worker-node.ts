import { parentPort } from "node:worker_threads";
import { lockdown } from "./compile.ts";
import { createSandbox, type ToWorker } from "./core.ts";

// Node entry, used by tests to exercise the same sandbox and the timeout kill.
const port = parentPort!;
const handle = createSandbox((m) => port.postMessage(m));
lockdown();
port.on("message", (m: ToWorker) => handle(m));
