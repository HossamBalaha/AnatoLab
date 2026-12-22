/**
 * dereference-standalone.js — resolve every symlink under the build output
 * into real files before the desktop packager walks it.
 *
 * electron-builder (and the Windows NSIS toolchain behind it) walks the
 * packaged tree; a junction or symlink inside the build output can be
 * skipped, double-followed, or packed as a dangling link depending on the
 * platform — so the packaging step always starts from a fully
 * dereferenced tree. On a plain `vite build` output this is a no-op (no
 * symlinks are produced); the script exists so the packaging chain
 * `vite build -> dereference -> electron-builder` is safe on every
 * checkout, cache and CI runner, whatever the bundler or a plugin
 * dropped into dist/ (hashed asset hardlinks, cache junctions, linked
 * content from other build steps).
 *
 * Usage (from the repo root, after `npm run build`):
 *   node scripts/dereference-standalone.js
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function dereferenceDir(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir)) {
    const fullPath = path.join(dir, entry);
    const stat = fs.lstatSync(fullPath);

    if (stat.isSymbolicLink()) {
      const target = fs.realpathSync(fullPath);
      fs.unlinkSync(fullPath);
      fs.cpSync(target, fullPath, { recursive: true });
    } else if (stat.isDirectory()) {
      dereferenceDir(fullPath);
    }
  }
}

const distDir = path.join(__dirname, "..", "dist");
dereferenceDir(distDir);
console.log("Dereferenced build output symlinks successfully.");
