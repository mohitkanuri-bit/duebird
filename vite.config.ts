import { defineConfig } from 'vitest/config';

// Relative asset paths, so the build works from any folder: GitHub Pages, a USB stick, a school server.
export default defineConfig({
  base: './',
  build: { target: 'es2022' },
  test: { include: ['test/**/*.test.ts'], environment: 'node' },
});
