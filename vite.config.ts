// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

import { getGithubPagesBase } from "./src/lib/pages-build";

const githubPagesBase = getGithubPagesBase(
  process.env.GITHUB_PAGES === "true",
  process.env.GITHUB_REPOSITORY,
);
const dockerBuild = process.env.DOCKER_BUILD === "true";

export default defineConfig({
  serverFnErrorLogger: false,
  ssrErrorLogger: false,
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  nitro: dockerBuild ? { preset: "node-server" } : undefined,
  vite: {
    base: githubPagesBase,
  },
});
