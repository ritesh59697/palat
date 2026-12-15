import { defineConfig, loadEnv, type Plugin } from "vite";
import { createApi } from "./server/http.ts";

// Dev server mounts the same /api handler the production server uses.
function api(env: Record<string, string>): Plugin {
  return {
    name: "palat-api",
    configureServer(server) { server.middlewares.use(createApi(env)); },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return { plugins: [api(env)], worker: { format: "es" }, server: { port: Number(env.DEV_PORT ?? 5173) } };
});
