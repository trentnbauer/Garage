// Builds the read-only public demo (GitHub Pages): sample data in memory, no server.
import { cpSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react(), {
    name: 'demo-public', // demo-only photos live outside public/ so the Docker build never serves them
    closeBundle() { cpSync('demo-public', 'dist-demo', { recursive: true }); },
  }],
  base: './',
  define: { 'import.meta.env.VITE_DEMO': JSON.stringify('1') },
  build: { outDir: 'dist-demo', rollupOptions: { input: 'demo.html' } },
});
