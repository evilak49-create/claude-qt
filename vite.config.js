import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import staticCache from './static-cache-build.js'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.RENTAL_API_PROXY_TARGET || 'http://127.0.0.1:8000'
  return {
    plugins: [vue(), staticCache()],
    build: {
      assetsInlineLimit: (file) => file.includes('/flag-icons/flags/') ? false : undefined,
      rollupOptions: {
        input: {
          main: fileURLToPath(new URL('./index.html', import.meta.url)),
          neon: fileURLToPath(new URL('./home-neon.html', import.meta.url)),
        },
      },
    },
    server: { proxy: { '/api': target, '/storage': target } },
    preview: { proxy: { '/api': target, '/storage': target } },
  }
})
