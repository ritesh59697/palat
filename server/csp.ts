// The page never evaluates code. Only the sandbox worker compiles rules, and its own policy blocks all network access.
const PAGE = "default-src 'self'; connect-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'";
const WORKER = "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none'";

/** Vite emits the sandbox worker as /assets/worker-<hash>.js. A worker script's own response header sets its policy. */
export const cspFor = (path: string): string => (/^\/assets\/worker-[\w-]+\.js$/.test(path) ? WORKER : PAGE);
