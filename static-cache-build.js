import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

export default function staticCache() {
  return {
    name: 'rental-static-cache',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const files = Object.keys(bundle).filter((file) => !file.endsWith('.map')).sort()
        const worker = readFileSync(new URL('./src/static-cache-worker.js', import.meta.url), 'utf8')
        const hash = createHash('sha256').update(worker)

        for (const file of files) {
          const output = bundle[file]
          hash.update(file).update(output.type === 'chunk' ? output.code : output.source)
        }

        const version = hash.digest('hex').slice(0, 16)
        this.emitFile({
          type: 'asset',
          fileName: 'static-cache.js',
          source: `const build = ${JSON.stringify({ version, files })};\n${worker}`,
        })
      },
    },
  }
}
