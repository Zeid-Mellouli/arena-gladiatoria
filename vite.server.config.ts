// The server bundle (ADR 007): the shared rules and the data, compiled with Vite.
import { defineConfig } from 'vite';

export default defineConfig({
  build: { ssr: 'server/main.ts', outDir: 'dist-server', emptyOutDir: true },
});
