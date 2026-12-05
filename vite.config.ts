/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { classroomServer } from './tools/viteClassroom.mjs'

// VITE_BASE controls the deploy sub-path.
//   - unset  -> '/'            (local dev, sandbox preview, *.github.io root repos)
//   - set    -> '/<repo-name>/' (GitHub Pages project repos; set in the deploy workflow)
export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react(), tailwindcss(), classroomServer()],
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  // Dev-server cold-start warmup: pre-transform the atlas entry pages so the
  // FIRST navigation to the 3D atlas does not freeze the main thread for
  // seconds while Vite compiles three.js + the scene stack on demand (the
  // "skeleton done, blank screen until the UI loads" defect). Vite keeps the
  // transformed modules warm, so the route paints its skeleton immediately.
  server: {
    warmup: {
      clientFiles: [
        '/',
        '/index.html',
        'src/App.tsx',
        'src/features/atlas/AtlasPage.tsx',
        'src/features/explorer/ExplorerPage.tsx',
        'src/features/physiology/PhysiologyHubPage.tsx',
        'src/features/quiz/QuizHubPage.tsx',
        'src/three/scene/SceneManager.ts',
        'src/three/loaders/bodyparts.ts',
      ],
    },
  },
  build: {
    target: 'es2020',
    outDir: 'dist',
    // Lightning CSS understands Bootstrap's `@charset "UTF-8"` at-rule that
    // esbuild (the previous default minifier) reported as an unknown at-rule.
    cssMinify: 'lightningcss',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        // One chunk for the whole react ecosystem + the react-dependent UI
        // libs. Splitting react from react-i18next/cmdk/sonner/zustand made
        // Rollup place the react CJS interop facade in the UI chunk, creating
        // a vendor-react <-> vendor-ui evaluation cycle (undefined React at
        // boot). Merging them removes the cycle for good; three.js and uPlot
        // stay separate (they never import react).
        manualChunks: {
          'vendor-three': ['three'],
          'vendor-uplot': ['uplot'],
          'vendor-react': [
            'react',
            'react-dom',
            'react-router-dom',
            'framer-motion',
            'lucide-react',
            'cmdk',
            'sonner',
            'zustand',
            'i18next',
            'react-i18next',
          ],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.spec.ts'],
    // the Playwright E2E suite (tests/e2e) runs through `bunx playwright
    // test`, never through vitest — exclude it from the unit/audit runner
    exclude: ['tests/e2e/**', 'node_modules/**'],
  },
})
