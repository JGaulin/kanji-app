/// <reference types="vitest/config" />
import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import os from 'node:os'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Local test endpoint (phone mode only): accepts a backup JSON via form POST and
 * returns it as an attachment download. Used to test whether iOS saves server
 * attachment downloads silently to Downloads (vs previewing blob downloads).
 */
function backupDownloadPlugin() {
  const store = new Map<string, string>()
  let counter = 0
  const handler = (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (req.method === 'POST') {
      const chunks: Buffer[] = []
      let size = 0
      req.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > 5 * 1024 * 1024) req.destroy()
        chunks.push(chunk)
      })
      req.on('end', () => {
        try {
          const body = Buffer.concat(chunks).toString('utf-8')
          const parsed = JSON.parse(body) as { app?: string }
          if (parsed.app !== 'kanji-app') throw new Error('not a kanji backup')
          const id = `${Date.now()}-${counter++}`
          store.set(id, body)
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ id }))
        } catch (e) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'text/plain')
          res.end(`Bad backup: ${(e as Error).message}`)
        }
      })
      return
    }
    if (req.method === 'GET') {
      const body = store.get(url.searchParams.get('id') ?? '')
      if (!body) {
        res.statusCode = 404
        res.end('Unknown backup id')
        return
      }
      res.setHeader('Content-Disposition', 'attachment; filename="kanji-latest.json"')
      res.setHeader('Content-Type', 'application/octet-stream')
      res.end(body)
      return
    }
    res.statusCode = 405
    res.end('Method not allowed')
  }
  return {
    name: 'backup-download-endpoint',
    configureServer(server: { middlewares: { use: (p: string, h: typeof handler) => void } }) {
      server.middlewares.use('/api/backup-download', handler)
    },
    configurePreviewServer(server: { middlewares: { use: (p: string, h: typeof handler) => void } }) {
      server.middlewares.use('/api/backup-download', handler)
    },
  }
}

// Modes:
//   (default / production) -> the real app, "Kanji"
//   phone                  -> DEV copy for testing on the iPhone over local HTTPS, "Kanji DEV"
export default defineConfig(({ mode }) => {
  const isPhone = mode === 'phone'
  const certFile = 'certs/dev-cert.pem'
  const keyFile = 'certs/dev-key.pem'
  const https =
    isPhone && fs.existsSync(certFile) && fs.existsSync(keyFile)
      ? { cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) }
      : undefined
  if (isPhone && !https) {
    console.warn('\n⚠️  certs/ missing — run `npm run certs` first (see TESTING.md)\n')
  }
  if (isPhone) {
    const host = os.hostname().replace(/\.local$/, '')
    console.log(`\n📱 On your iPhone open:  https://${host}.local:5173\n`)
  }

  const appName = isPhone ? 'Kanji DEV' : 'Kanji'
  const iconPrefix = isPhone ? 'icons/dev-' : 'icons/'

  return {
    base: './',
    define: { __APP_VARIANT__: JSON.stringify(isPhone ? 'dev' : 'prod') },
    plugins: [
      react(),
      ...(isPhone ? [backupDownloadPlugin()] : []),
      VitePWA({
        registerType: 'autoUpdate',
        // No dev service worker: dev:phone must always serve fresh code
        // (a dev SW made the installed app serve stale bundles on iOS).
        // Offline testing uses preview:phone (production build + real SW).
        devOptions: { enabled: false },
        includeAssets: [`${iconPrefix}icon-180.png`],
        manifest: {
          name: appName,
          short_name: appName,
          start_url: './',
          scope: './',
          display: 'standalone',
          background_color: '#1e1e24',
          theme_color: '#1e1e24',
          icons: [
            { src: `${iconPrefix}icon-180.png`, sizes: '180x180', type: 'image/png' },
            { src: `${iconPrefix}icon-512.png`, sizes: '512x512', type: 'image/png' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,png,svg,json,webmanifest}'],
          // content/words.json (~2.6 MB) must be precached for offline use
          maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        },
      }),
      {
        // Swap the apple-touch-icon + title so the DEV copy is visually distinct.
        name: 'variant-html',
        transformIndexHtml: (html: string) =>
          html.replaceAll('%APP_NAME%', appName).replaceAll('%ICON_PREFIX%', iconPrefix),
      },
    ],
    server: { host: isPhone, port: 5173, https },
    preview: { host: isPhone, port: 5173, https },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
      setupFiles: ['src/test/setup.ts'],
    },
  }
})
