import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: [
    {
      entry: { index: "src/index.ts", color: "src/color.ts" },
      platform: "node",
      format: "esm",
      target: "node22",
      fixedExtension: true,
      dts: true,
      clean: true,
    },
  ],
});
