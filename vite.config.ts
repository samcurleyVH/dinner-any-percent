import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5199, strictPort: true, host: 'localhost' },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
