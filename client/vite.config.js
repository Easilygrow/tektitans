import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Allow access through Microsoft Dev Tunnels (*.devtunnels.ms)
    allowedHosts: ['.devtunnels.ms'],
    proxy: { '/api': 'http://localhost:5000', '/sitemap.xml': 'http://localhost:5000' }
  }
});
