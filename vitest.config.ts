import { defineConfig } from "vitest/config";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
      "server-only": fileURLToPath(
        new URL("./test/server-only.ts", import.meta.url)
      ),
      "next/link": fileURLToPath(
        new URL("./test/next-link.tsx", import.meta.url)
      ),
    },
  },
  test: {
    environment: "node",
  },
});
