import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
const release = crypto.randomUUID()
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'orbitail-release',
      apply: 'build',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'release.json', source: JSON.stringify({ release }) })
      },
    },
  ],
  define: {
    'import.meta.env.VITE_RELEASE': JSON.stringify(release),
    'import.meta.env.VITE_ORBITAIL_BUILD': JSON.stringify(
      new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    ),
  },
  build: {
    minify: 'oxc',
    cssMinify: 'lightningcss',
    reportCompressedSize: false,
  },
  optimizeDeps: {
    exclude: ['@silurus/ooxml', '@silurus/ooxml-legacy-office'],
    include: [
      'papaparse',
      'pdfjs-dist',
      '@ops/shared > fflate',
      'react-easy-crop',
      'exceljs',
      'pdfmake/build/pdfmake',
      'pdfmake/build/vfs_fonts',
    ],
  },
  server: {
    port: 5174,
    strictPort: true,
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/CFSECRET',
        '**/.git/**',
        '**/.wrangler/**',
        '**/.dev.vars*',
      ],
    },
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', ws: true },
      '/manifest.webmanifest': 'http://127.0.0.1:8787',
    },
  },
})
