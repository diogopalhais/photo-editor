import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  server: { port: 5180, strictPort: true },
  assetsInclude: ['**/*.cube'],
  worker: { format: 'es' },
  // These packages load their .wasm files relative to their own location.
  optimizeDeps: { exclude: ['@jsquash/jpeg', '@jsquash/webp'] },
  test: { include: ['tests/**/*.test.ts'] },
});
