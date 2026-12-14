import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // O DOMPurify precisa de um DOM para sanitizar.
    environment: 'jsdom',
    include: ['test/unit/**/*.test.ts'],
  },
});
