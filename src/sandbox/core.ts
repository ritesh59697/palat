import { clearLooks, createWorld, restore, snapshot, step } from "../engine/engine.ts";
import { DEFAULT_HOOKS } from "../engine/defaults.ts";
import type { Hooks, HookSources, Input, Snapshot, World } from "../engine/types.ts";
import { compileHooks, CompileError } from "./compile.ts";
import { runProbe, type ProbeResult } from "./probe.ts";
import { runSim, type SimReport } from "./sim-test.ts";

export type ToWorker =
  | { type: "load"; hooks: HookSources; world?: Snapshot }
  | { type: "swap"; hooks: HookSources }
  | { type: "step"; input: Input; ticks: number; dt: number }
  | { type: "test"; hooks: HookSources }
  | { type: "probe"; oldHooks: HookSources; newHooks: HookSources };
export type FromWorker =
  | { type: "loaded"; world: Snapshot }
  | { type: "swapped" }
  | { type: "loadError"; error: string }
  | { type: "frame"; world: Snapshot }
  | { type: "fault"; error: string; world: Snapshot }
  | { type: "report"; report: SimReport }
  | { type: "probeResult"; result: ProbeResult };

/** Worker-side state machine. `post` is the only way out; the host validates what comes back. */
export function createSandbox(post: (m: FromWorker) => void) {
  let hooks: Hooks | null = null;
  let world: World = createWorld();
  return (m: ToWorker): void => {
    try {
      if (m.type === "load") {
        hooks = compileHooks(m.hooks ?? DEFAULT_HOOKS);
        world = m.world ? restore(m.world) : createWorld();
        post({ type: "loaded", world: snapshot(world) });
      } else if (m.type === "swap") {
        hooks = compileHooks(m.hooks);
        clearLooks(world);
        post({ type: "swapped" });
      } else if (m.type === "test") {
        post({ type: "report", report: runSim(compileHooks(m.hooks)) });
      } else if (m.type === "probe") {
        post({ type: "probeResult", result: runProbe(m.oldHooks, m.newHooks) });
      } else if (m.type === "step") {
        if (!hooks) throw new CompileError("not loaded");
        const before = snapshot(world);
        try {
          for (let i = 0; i < m.ticks; i++) step(world, hooks, i === 0 ? m.input : { ...m.input, jumpPressed: false }, m.dt);
          post({ type: "frame", world: snapshot(world) });
        } catch (err) {
          world = restore(before);
          post({ type: "fault", error: (err as Error)?.message ?? String(err), world: before });
        }
      }
    } catch (err) {
      post({ type: "loadError", error: (err as Error)?.message ?? String(err) });
    }
  };
}
