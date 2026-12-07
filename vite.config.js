import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// base './' lets the built site work from any folder or URL path (GitHub Pages, a USB stick behind a static server...).
export default defineConfig({ base: './', plugins: [vue()], server: { port: 5173 } })
