import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// @vitejs/plugin-react enables the JSX source transform in dev, which attaches
// _debugSource (file + line) to each element's fiber — that's what Redline reads
// to pin a selected element back to its component source.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
});
