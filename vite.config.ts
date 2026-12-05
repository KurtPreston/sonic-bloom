import { appendFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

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
  plugins: [
    react(),
    playtestTelemetryPlugin(),
    // Generate web app manifest and offline service worker for PWA installation
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Sonic Bloom',
        short_name: 'Sonic Bloom',
        description: 'Interactive musical bloom sandbox with Web Audio and Web MIDI support.',
        theme_color: '#080b14',
        background_color: '#080b14',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        navigateFallbackDenylist: [/^\/__telemetry/],
      },
    }),
  ],
})
