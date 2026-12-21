import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const ROOT_DIR = import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url));

function syncOnnxRuntimeAssets(sourceDir: string, targetDir: string): void {
  if (!fs.existsSync(sourceDir)) {
    return;
  }
  fs.mkdirSync(targetDir, {recursive: true});
  const entries = fs.readdirSync(sourceDir);
  for (const fileName of entries) {
    if (!/^ort-wasm.*\.(wasm|mjs)$/.test(fileName)) {
      continue;
    }
    const srcPath = path.join(sourceDir, fileName);
    const dstPath = path.join(targetDir, fileName);
    if (fs.existsSync(dstPath)) {
      const srcStat = fs.statSync(srcPath);
      const dstStat = fs.statSync(dstPath);
      if (srcStat.size === dstStat.size) {
        continue;
      }
    }
    fs.copyFileSync(srcPath, dstPath);
  }
}

export default defineConfig(() => {
  const onnxDistDir = path.resolve(ROOT_DIR, 'node_modules/onnxruntime-web/dist');
  const publicOnnxDir = path.resolve(ROOT_DIR, 'public/onnx');

  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies ONNX Runtime .wasm and .mjs files into public/onnx/ (and dist/onnx/ on build)
      // so Piper and Kokoro load WASM runtime locally from ./onnx/ instead of relying only on CDN.
      {
        name: 'copy-onnx-wasm-assets',
        configResolved(): void {
          syncOnnxRuntimeAssets(onnxDistDir, publicOnnxDir);
        },
        buildStart(): void {
          syncOnnxRuntimeAssets(onnxDistDir, publicOnnxDir);
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distOnnxDir = path.resolve(ROOT_DIR, 'dist/onnx');
          if (fs.existsSync(path.resolve(ROOT_DIR, 'dist'))) {
            syncOnnxRuntimeAssets(onnxDistDir, distOnnxDir);
          }
        },
      },
      // Local dev/preview adapter for Vercel serverless route /api/library-proxy
      {
        name: 'local-library-proxy-middleware',
        configureServer(server) {
          server.middlewares.use('/api/library-proxy', async (req, res, next) => {
            try {
              const mod = await import('./api/library-proxy.js');
              const proxyHandler = mod.default || mod.createLibraryProxyHandler();
              await proxyHandler(req, res);
            } catch (err) {
              next(err);
            }
          });
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      sourcemap: false,
      chunkSizeWarningLimit: 3000,
    },
    worker: {
      format: 'es' as const,
    },
    resolve: {
      alias: {
        '@': path.resolve(ROOT_DIR, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
