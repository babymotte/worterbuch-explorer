import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import dependencyLicenses from "./vite-plugin-licenses";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), dependencyLicenses()],
  define: {
    // By default, Vite doesn't include shims for NodeJS/
    // necessary for segment analytics lib to work
    global: {},
  },
  test: {
    environment: "jsdom",
    setupFiles: "./test/setup.js",
  },
});
