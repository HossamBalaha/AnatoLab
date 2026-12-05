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
        // boot). Merging them removes the cycle for good.
        //
        // The other vendor groups below carry packages with NO react imports
        // (three + its jsm subpaths, uPlot, the math stack KaTeX and
        // Bootstrap pull in) so they can never enter that cycle — they only
        // spread the entry chunk over parallel, long-cached downloads:
        //   vendor-math   mathjs (+ decimal.js/typed-function/complex.js)
        //   vendor-katex  KaTeX (587 kB unminified rode the index chunk)
        //   vendor-boot   Bootstrap's JS (Tab/Modal live in the shell)
        // The object form resolves each key to its entry and takes the
        // module's whole dependency subtree along, which is why the bare
        // 'react-dom' listing alone was not enough — react-dom/client and
        // the deep three/examples/jsm subpaths are separate entries that
        // need naming too.
        manualChunks: {
          'vendor-three': [
            'three',
            'three/examples/jsm/controls/OrbitControls.js',
            'three/examples/jsm/environments/RoomEnvironment.js',
            'three/examples/jsm/libs/meshopt_decoder.module.js',
            'three/examples/jsm/loaders/GLTFLoader.js',
            'three/examples/jsm/postprocessing/EffectComposer.js',
            'three/examples/jsm/postprocessing/OutputPass.js',
            'three/examples/jsm/postprocessing/RenderPass.js',
            'three/examples/jsm/postprocessing/SSAOPass.js',
            'three/examples/jsm/postprocessing/UnrealBloomPass.js',
            'three/examples/jsm/renderers/CSS2DRenderer.js',
            'three/examples/jsm/utils/BufferGeometryUtils.js',
          ],
          'vendor-uplot': ['uplot'],
          'vendor-react': [
            'react',
            'react-dom',
            'react-dom/client',
            'react-router-dom',
            'framer-motion',
            'lucide-react',
            'cmdk',
            'sonner',
            'zustand',
            'i18next',
            'react-i18next',
          ],
          'vendor-math': ['mathjs', 'decimal.js', 'typed-function', 'complex.js'],
          'vendor-katex': ['katex'],
          'vendor-bootstrap': ['bootstrap'],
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
