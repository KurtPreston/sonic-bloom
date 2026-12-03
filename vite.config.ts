import { appendFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Dev-only middleware that appends playtest telemetry records to playtest-logs/attempts.jsonl
function playtestTelemetryPlugin(): Plugin {
  return {
    name: 'playtest-telemetry-logger',
    configureServer(server) {
      server.middlewares.use('/__telemetry', (req, res, next) => {
        if (req.method !== 'POST') {
          next()
          return
        }
        let body = ''
        req.on('data', (chunk: Buffer) => {
          body += chunk.toString('utf8')
        })
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body) as unknown
            const logDir = resolve(process.cwd(), 'playtest-logs')
            mkdirSync(logDir, { recursive: true })
            appendFileSync(resolve(logDir, 'attempts.jsonl'), `${JSON.stringify(parsed)}\n`, 'utf8')
            res.statusCode = 204
            res.end()
          } catch {
            res.statusCode = 400
            res.end('Invalid telemetry JSON')
          }
        })
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), playtestTelemetryPlugin()],
})
