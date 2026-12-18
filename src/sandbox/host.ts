import { PROBE, SANDBOX } from "../engine/config.ts";
import type { HookSources, Input, Snapshot } from "../engine/types.ts";
import type { FromWorker, ToWorker } from "./core.ts";
import type { ProbeResult } from "./probe.ts";
import type { SimReport } from "./sim-test.ts";

export interface WorkerLike {
  post(m: ToWorker): void;
  onMessage(cb: (m: FromWorker) => void): void;
  terminate(): void;
}
export type Spawn = () => WorkerLike;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const known = ["loaded", "swapped", "loadError", "frame", "fault", "report", "probeResult"];

const emptyProbe = (): ProbeResult => ({ kinds: [], player: false, notes: [] });

/** One-shot request/response with a hard kill. Anything not answered in `ms` is terminated. */
function ask(w: WorkerLike, msg: ToWorker, want: string[], ms: number): Promise<FromWorker> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { w.terminate(); reject(new TimeoutError(`no answer in ${ms} ms`)); }, ms);
    w.onMessage((m) => {
      if (!isObj(m) || !known.includes(String(m.type))) return;
      if (!want.includes(m.type) && m.type !== "loadError") return;
      clearTimeout(timer);
      resolve(m);
    });
    w.post(msg);
  });
}
export class TimeoutError extends Error {}

export interface TestOutcome { ok: boolean; report?: SimReport; error?: string; timedOut?: boolean }

/** Runs the sim gate in a throwaway worker so a hung rule cannot touch the live game. */
export async function runTestInSandbox(spawn: Spawn, hooks: HookSources, timeoutMs: number = SANDBOX.testTimeoutMs): Promise<TestOutcome> {
  const w = spawn();
  try {
    const m = await ask(w, { type: "test", hooks }, ["report"], timeoutMs);
    if (m.type === "loadError") return { ok: false, error: m.error };
    if (m.type !== "report") return { ok: false, error: "unexpected reply" };
    return { ok: m.report.ok, report: m.report };
  } catch (err) {
    return { ok: false, error: (err as Error).message, timedOut: err instanceof TimeoutError };
  } finally { w.terminate(); }
}

/**
 * Runs both rule sets in a throwaway worker and reports what measurably differs.
 * Never throws: a hook set that does not compile, or one that never answers, yields an empty result.
 */
export async function probeChange(
  spawn: Spawn,
  oldHooks: HookSources,
  newHooks: HookSources,
  timeoutMs: number = PROBE.timeoutMs,
): Promise<ProbeResult> {
  let w: WorkerLike | null = null;
  try {
    w = spawn();
    const m = await ask(w, { type: "probe", oldHooks, newHooks }, ["probeResult"], timeoutMs);
    return m.type === "probeResult" ? m.result : emptyProbe();
  } catch {
    return emptyProbe();
  } finally {
    w?.terminate();
  }
}

/** Live game worker. If a step hangs it is killed and rebuilt from the last good world and rules. */
export class LiveGame {
  world: Snapshot | null = null;
  lastGood: HookSources;
  private prev: HookSources | null = null; // rules before the newest swap
  restarts = 0;
  private w: WorkerLike | null = null;
  private pending = 0;
  private tail: Promise<unknown> = Promise.resolve();
  private get busy(): boolean { return this.pending > 0; }
  private spawn: Spawn;
  private onEvent: (e: { type: string; detail?: string }) => void;
  constructor(spawn: Spawn, hooks: HookSources, onEvent: (e: { type: string; detail?: string }) => void = () => {}) {
    this.spawn = spawn; this.onEvent = onEvent; this.lastGood = hooks;
  }
  /** The worker answers one question at a time, so a swap must wait for a step already in flight. */
  private exclusive<T>(job: () => Promise<T>): Promise<T> {
    this.pending++;
    const run = this.tail.then(job).finally(() => { this.pending--; });
    this.tail = run.catch(() => {});
    return run;
  }
  async start(): Promise<void> {
    this.w = this.spawn();
    const m = await ask(this.w, { type: "load", hooks: this.lastGood, world: this.world ?? undefined }, ["loaded"], SANDBOX.testTimeoutMs);
    if (m.type === "loadError") throw new Error(m.error);
    if (m.type === "loaded") this.world = m.world;
  }
  /** Advance the game. Never rejects: on a hang it recovers and keeps the last good world. */
  async step(input: Input, ticks: number, dt: number): Promise<Snapshot | null> {
    if (this.busy || !this.w) return this.world;
    return this.exclusive(() => this.doStep(input, ticks, dt));
  }
  private async doStep(input: Input, ticks: number, dt: number): Promise<Snapshot | null> {
    if (!this.w) return this.world;
    try {
      const m = await ask(this.w, { type: "step", input, ticks, dt }, ["frame", "fault"], SANDBOX.stepTimeoutMs);
      if (m.type === "frame") this.world = m.world;
      else if (m.type === "fault") {
        this.world = m.world;
        this.onEvent({ type: "fault", detail: m.error });
        await this.rollback(); // the newest rules threw at runtime
      }
    } catch (err) {
      this.restarts++;
      this.onEvent({ type: "killed", detail: (err as Error).message });
      if (this.prev) { this.lastGood = this.prev; this.prev = null; }
      await this.start().catch(() => {});
    }
    return this.world;
  }
  /** Hot-swap rules in the live worker; world state is kept. Resolves false if compile fails. */
  swap(hooks: HookSources): Promise<boolean> {
    return this.exclusive(() => this.doSwap(hooks));
  }
  private async doSwap(hooks: HookSources): Promise<boolean> {
    if (!this.w) return false;
    const m = await ask(this.w, { type: "swap", hooks }, ["swapped"], SANDBOX.testTimeoutMs).catch(() => null);
    if (m?.type === "swapped") { this.prev = this.lastGood; this.lastGood = hooks; return true; }
    return false;
  }
  /** Restart the level with these rules, dropping everything earlier rules left in the world. */
  reset(hooks: HookSources): Promise<boolean> {
    return this.exclusive(async () => {
      if (!this.w) return false;
      const m = await ask(this.w, { type: "load", hooks }, ["loaded"], SANDBOX.testTimeoutMs).catch(() => null);
      if (m?.type !== "loaded") return false;
      this.world = m.world; this.prev = null; this.lastGood = hooks;
      return true;
    });
  }
  /** Go back to the rules that were live before the newest swap. */
  private async rollback(): Promise<boolean> {
    const back = this.prev ?? this.lastGood;
    this.prev = null;
    const ok = await this.doSwap(back);
    this.prev = null;
    return ok;
  }
  stop(): void { this.w?.terminate(); this.w = null; }
}

export function browserSpawn(): WorkerLike {
  const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  return {
    post: (m) => w.postMessage(m),
    onMessage: (cb) => { w.onmessage = (e) => cb(e.data as FromWorker); },
    terminate: () => w.terminate(),
  };
}
