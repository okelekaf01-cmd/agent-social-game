import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

function fromRoot(path: string): string {
  return fileURLToPath(new URL(path, import.meta.url));
}

export default defineConfig({
  resolve: {
    alias: {
      "@fieldtrip/game-kernel": fromRoot("./packages/game-kernel/src/index.ts"),
      "@fieldtrip/last-night-train": fromRoot(
        "./packages/scenarios/last-night-train/src/index.ts"
      ),
      "@fieldtrip/testkit": fromRoot("./packages/testkit/src/index.ts"),
      "@fieldtrip/protocol": fromRoot("./packages/protocol/src/index.ts"),
      "@fieldtrip/infrastructure": fromRoot(
        "./packages/infrastructure/src/index.ts"
      ),
      "@fieldtrip/application": fromRoot(
        "./packages/application/src/index.ts"
      )
    }
  },
  test: {
    include: ["tests/**/*.test.ts"]
  }
});
