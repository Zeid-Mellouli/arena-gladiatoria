import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  assetsInclude: ['**/*.glb', '**/*.gltf', '**/*.hdr', '**/*.ktx2'],
  server: { port: 5173 },
  preview: { port: 4173, strictPort: true },
  build: {
    outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 2000,
    // The solo game and the online game are two pages.
    rollupOptions: { input: { main: 'index.html', online: 'online.html' } },
  },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
