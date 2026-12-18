import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// NEXT_PUBLIC_* variables are exposed to the browser (URL + anon/publishable key only).
// Secrets (SUPABASE_SERVICE_ROLE_KEY, OPENAI_API_KEY, STOCK_API_KEY) have no prefix and stay server-side.
export default defineConfig({
  plugins: [react()],
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  server: { port: 3000, proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: true } } },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
} as never)