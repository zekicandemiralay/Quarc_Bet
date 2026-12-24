import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The same split as nginx.conf in production: sign-in goes to the shared quarc-auth, the rest to this app's backend.
const proxy = {
  '/api/auth': { target: process.env.VITE_AUTH_PROXY_TARGET || 'http://localhost:3002', changeOrigin: false },
  '/api': { target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:3013', changeOrigin: false },
};

export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
});
