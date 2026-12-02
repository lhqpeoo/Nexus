import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

export default defineConfig(({ mode }) => ({
  base: '/',
  build: {
    sourcemap: mode === 'development' ? 'inline' : false,
    minify: mode !== 'development',
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'react-router-dom': fileURLToPath(new URL('./src/components/ui/RouterShim.tsx', import.meta.url)),
    },
  },
  server: {
    proxy: { '/api': { target: process.env.NEXUS_API_TARGET || 'http://127.0.0.1:3001', changeOrigin: false, ws: true } },
    host: '0.0.0.0',
    port: parseInt(process.env.PORT || '8443'),
    strictPort: true,
  },
  preview: {
    proxy: { '/api': { target: 'http://127.0.0.1:3001', changeOrigin: false, ws: true } },
    host: '0.0.0.0',
    port: parseInt(process.env.PORT || '8443'),
  },
}))
