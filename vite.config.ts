import { defineConfig } from 'vite'
import path from 'path'
import { existsSync, readFileSync, readdirSync } from 'fs'
import { createHash } from 'crypto'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { isOnDemandChunk, precacheList, shellWorkerSource } from './src/sw/shellWorker'

// Android remote push needs Firebase: android/app/google-services.json. Every
// build that has the file switches FCM on by itself (VITE_ANDROID_PUSH in the
// environment still wins), so a plain `vite build` + `cap sync` APK gets push.
const androidPush =
  process.env.VITE_ANDROID_PUSH ??
  (existsSync(path.resolve(__dirname, 'android/app/google-services.json')) ? 'true' : 'false')

// The web bundle's version for the minimum version check (paid plans P4,
// src/lib/minVersion.ts): the build time, yyyymmddhhmm in UTC.
const webBuild =
  process.env.BW_WEB_BUILD ??
  new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12)

// The web app shell's service worker (src/sw/shellWorker.ts, Codex review
// 12-13 B6), emitted as /sw.js with this build's files. VITE_SHELL_WORKER=off
// emits the kill-switch worker (unregisters itself, deletes its caches).
function shellWorkerPlugin(): Plugin {
  return {
    name: 'bw-shell-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const precache = precacheList(Object.keys(bundle).filter((f) => !isOnDemandChunk(bundle[f])))
      const onDemand = precacheList(Object.keys(bundle).filter((f) => isOnDemandChunk(bundle[f])))
      // The build minute plus the file list: two builds in one minute get their own cache.
      const version = `${webBuild}-${createHash('sha256').update(precache.join('\n')).digest('hex').slice(0, 8)}`
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: shellWorkerSource({ version, precache, onDemand, off: process.env.VITE_SHELL_WORKER === 'off' }),
      })
    },
  }
}

// pdf.js's data files (the standard fonts, the character maps, the image
// decoders, the colour profile), served by the app itself at /pdfjs/… for ChatPdfPages: no CDN, and
// inside the native apps they work offline. Not copied: quickjs (PDF scripting,
// which the viewer never runs).
function pdfjsAssetsPlugin(): Plugin {
  const root = path.resolve(__dirname, 'node_modules/pdfjs-dist')
  const files = () =>
    ['standard_fonts', 'cmaps', 'wasm', 'iccs'].flatMap((dir) =>
      readdirSync(path.join(root, dir))
        .filter((f) => !/quickjs/i.test(f))
        .map((f) => `${dir}/${f}`),
    )
  return {
    name: 'bw-pdfjs-assets',
    generateBundle() {
      for (const f of files()) this.emitFile({ type: 'asset', fileName: `pdfjs/${f}`, source: readFileSync(path.join(root, f)) })
    },
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const f = (req.url ?? '').split('?')[0].slice(1)
        if (!files().includes(f)) return next()
        if (f.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm')
        else if (f.endsWith('.js')) res.setHeader('Content-Type', 'text/javascript')
        res.end(readFileSync(path.join(root, f)))
      })
    },
  }
}

export default defineConfig(({ mode }) => ({
  define: {
    'import.meta.env.VITE_ANDROID_PUSH': JSON.stringify(androidPush),
    'import.meta.env.VITE_WEB_BUILD': JSON.stringify(webBuild),
  },
  plugins: [
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used – do not remove them
    react(),
    tailwindcss(),
    shellWorkerPlugin(),
    pdfjsAssetsPlugin(),
  ],
  // Production builds drop console.log/info/debug (they printed push tokens,
  // notification payloads and user ids: audit PR-116). warn/error stay.
  esbuild: mode === 'production' ? { pure: ['console.log', 'console.info', 'console.debug'] } : undefined,
  build: {
    rollupOptions: {
      // Second page: /unsubscribe.html (product news emails, migration 065).
      input: {
        main: path.resolve(__dirname, 'index.html'),
        unsubscribe: path.resolve(__dirname, 'unsubscribe.html'),
        // Third page: /deputy.html (deputy reply link, migration 084).
        deputy: path.resolve(__dirname, 'deputy.html'),
        // Fourth page: /rider.html (the venue's read-only rider link, migration 093).
        rider: path.resolve(__dirname, 'rider.html'),
        // Fifth page: /quote.html (the client confirms a quote, migration 099).
        quote: path.resolve(__dirname, 'quote.html'),
        // Sixth page: /contract.html (the client's read-only contract link, migration 297).
        contract: path.resolve(__dirname, 'contract.html'),
      },
    },
  },
  server: {
    watch: {
      usePolling: true,
      interval: 100,
    },
  },
  resolve: {
    alias: {
      // Alias @ to the src directory
      '@': path.resolve(__dirname, './src'),
      // Route all Lucide icon imports to BandWith's unified custom icon system
      'lucide-react': path.resolve(__dirname, './src/app/components/icons'),
    },
  },
}))
