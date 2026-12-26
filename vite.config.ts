import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Vite only needs to watch the code. The server watches projects/ and assets/ itself.
  server: { watch: { ignored: ['**/projects/**', '**/assets/**', '**/examples/**', '**/.venv/**'] } },
  test: { include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'] },
});
