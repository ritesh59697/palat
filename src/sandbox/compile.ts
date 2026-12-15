import { DEFAULT_HOOKS } from "../engine/defaults.ts";
import { SANDBOX } from "../engine/config.ts";
import { HOOK_NAMES, type HookName, type HookSources, type Hooks } from "../engine/types.ts";

// Names a rule must not reach through scope. The real barrier is the worker (no DOM, no cookies)
// plus lockdown() deleting network globals; shadowing only covers casual access.
const SHADOWED = ["fetch", "XMLHttpRequest", "WebSocket", "importScripts", "postMessage", "self",
  "globalThis", "window", "document", "navigator", "indexedDB", "caches", "Worker", "process", "require"];

export class CompileError extends Error {}

export function mergeHooks(base: HookSources, patch: Partial<Record<string, string>>): HookSources {
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (!(HOOK_NAMES as readonly string[]).includes(k)) throw new CompileError(`unknown hook "${k}"`);
    if (typeof v !== "string") throw new CompileError(`hook "${k}" is not text`);
    out[k as HookName] = v;
  }
  return out;
}

export function compileHooks(src: HookSources): Hooks {
  const out: Partial<Hooks> = {};
  for (const name of HOOK_NAMES) {
    const text = src[name] ?? DEFAULT_HOOKS[name];
    if (typeof text !== "string" || !text.trim()) throw new CompileError(`hook "${name}" is empty`);
    if (text.length > SANDBOX.maxHookChars) throw new CompileError(`hook "${name}" is too long`);
    let fn: unknown;
    try {
      fn = new Function(...SHADOWED, `"use strict"; return (${text});`)();
    } catch (err) {
      throw new CompileError(`hook "${name}" does not compile: ${(err as Error).message}`);
    }
    if (typeof fn !== "function") throw new CompileError(`hook "${name}" is not a function`);
    (out as Record<string, unknown>)[name] = fn;
  }
  return out as Hooks;
}

/** Remove network and worker-spawning globals from the current scope. Call once, inside a worker. */
export function lockdown(): void {
  const g = globalThis as unknown as Record<string, unknown>;
  for (const n of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts",
    "indexedDB", "caches", "BroadcastChannel", "Worker", "SharedWorker", "navigator"]) {
    try { delete g[n]; } catch { /* non-configurable: shadowing still applies */ }
    try { Object.defineProperty(g, n, { value: undefined, configurable: false }); } catch { /* ignore */ }
  }
}
