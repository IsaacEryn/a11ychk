import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// 검사 서버(Vercel)와 같은 크로미엄·같은 실행 인자로 도는 시험. 리눅스 x64 전용이라 CI에서만 돈다.
export default defineConfig({
  test: {
    include: ["tests-chromium/**/*.test.ts"],
    testTimeout: 90_000,
    hookTimeout: 60_000,
  },
  resolve: {
    alias: {
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
