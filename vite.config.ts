import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Base path is configurable: "/" on a dedicated subdomain, "/simulateur-pret-immobilier/" otherwise (ADR-012).
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react()],
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
