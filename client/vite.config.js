import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Allow access through Microsoft Dev Tunnels (*.devtunnels.ms)
    allowedHosts: ['.devtunnels.ms'],
    // FAQ and blog text live in ../content so the API can serve the same text to crawlers.
    fs: { allow: ['..'] },
    proxy: { '/api': 'http://localhost:5000', '/sitemap.xml': 'http://localhost:5000' }
  }
});
