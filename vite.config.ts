import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Build-only. proccity doesn't run `vite dev` for the public site: Express serves this
// build's dist/ (src/server/web.ts), and `vite build --watch` rebuilds it on save.
export default defineConfig({
  plugins: [react()],
  resolve: {
    // Addons (none in use since the orbit camera went; kept for the next) import bare 'three'; point that at the WebGPU
    // build we use so the page bundles one copy of Three, not two.
    alias: [{ find: /^three$/, replacement: 'three/webgpu' }],
  },
  build: {
    // Two pages: the city, and the template bench (docs/superpowers/specs/2026-12-04-templates-bench-design.md).
    rolldownOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        bench: fileURLToPath(new URL('./bench.html', import.meta.url)),
      },
    },
  },
})
