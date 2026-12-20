import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    fs: { deny: ['.env', '.env.*', '**/*.env', '**/*.pem', '**/*.key', '**/.git/**', '**/private/**', '**/.runtime/**', '**/backend/**', '**/storage/**'] },
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${process.env.API_PORT || 3002}`,
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: 'dist',
    sourcemap: false
  }
});
