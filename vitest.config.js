import { defineConfig } from 'vitest/config';
import { transformWithEsbuild } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [{
    name: 'transform-component-jsx',
    enforce: 'pre',
    async transform(code, id) {
      const filePath = id.split('?')[0].replace(/\\/g, '/');
      if (!/\/src\/components\/(Logo|StatusBadge|PasswordInput)\.js$/.test(filePath)) return null;
      return transformWithEsbuild(code, filePath, { loader: 'jsx', jsx: 'automatic' });
    }
  }],
  resolve: {
    alias: { '@': path.join(root, 'src') }
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{js,jsx}'],
    clearMocks: true,
    restoreMocks: true,
    testTimeout: 10000
  }
});
