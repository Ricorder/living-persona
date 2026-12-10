import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Модули приложения импортируют друг друга через alias '@/', который знает Next.
// Vitest живёт вне Next, поэтому alias повторяется здесь.
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
});
