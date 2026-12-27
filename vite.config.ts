
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  server: {
    allowedHosts: [
      "tehnobootstudio.com",
      "www.tehnobootstudio.com",
    ],
  },
  tanstackStart: {
    server: { entry: "server" },
  },
  // Keep Lovable's sandbox behavior, but emit a standalone Node.js server
  // for normal production builds on a VPS, bare-metal Linux host, or Docker.
  nitro: {
    preset: "node-server",
    output: { dir: ".output" },
  },
} as any);
