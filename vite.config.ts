import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** Produce a manifest from this build, including the hashed fonts and chunks. */
function offlineCache(): Plugin {
  return {
    name: 'offline-cache',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const files = [...new Set(['index.html', 'mark.svg', ...Object.keys(bundle)])].sort()
      const worker = readFileSync(new URL('./src/offline.js', import.meta.url), 'utf8')
      const digest = createHash('sha256').update(worker).update(JSON.stringify(files))
      for (const output of Object.values(bundle)) {
        digest.update(output.type === 'chunk' ? output.code : output.source)
      }
      digest.update(readFileSync(new URL('./public/mark.svg', import.meta.url)))
      const version = digest.digest('hex').slice(0, 16)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const manifest = ${JSON.stringify({ files, version })}\n${worker}`,
      })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), offlineCache()],
})
