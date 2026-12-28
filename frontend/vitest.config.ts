import { defineConfig } from 'vitest/config';

// Unit tests for plain TypeScript only (filter rules, formatting). Nothing
// here renders components or loads React Native.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
