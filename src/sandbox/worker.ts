import { lockdown } from "./compile.ts";
import { createSandbox, type ToWorker } from "./core.ts";

// Browser entry. Capture postMessage first, then strip network globals before any rule compiles.
const ctx = self as unknown as { postMessage(m: unknown): void; onmessage: ((e: MessageEvent<ToWorker>) => void) | null };
const post = ctx.postMessage.bind(ctx);
const handle = createSandbox(post);
lockdown();
ctx.onmessage = (e) => handle(e.data);
