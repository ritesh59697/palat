import { Worker } from "node:worker_threads";
import { DEFAULT_HOOKS } from "../src/engine/defaults.ts";
import type { HookSources } from "../src/engine/types.ts";
import type { FromWorker } from "../src/sandbox/core.ts";
import type { Spawn } from "../src/sandbox/host.ts";

export const nodeSpawn: Spawn = () => {
  const w = new Worker(new URL("../src/sandbox/worker-node.ts", import.meta.url));
  return {
    post: (m) => w.postMessage(m),
    onMessage: (cb) => { w.removeAllListeners("message"); w.on("message", (m: FromWorker) => cb(m)); },
    terminate: () => { void w.terminate(); },
  };
};
export const withHook = (name: keyof HookSources, src: string): HookSources => ({ ...DEFAULT_HOOKS, [name]: src });
