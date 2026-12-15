import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { reviewServer } from './tools/factory/review-plugin.ts';

// `--mode single` ships the whole game as one HTML file.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [reviewServer(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  build: {
    target: 'es2022',
    outDir: mode === 'single' ? 'dist-single' : 'dist',
  },
}));
