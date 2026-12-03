import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();
const bundleDir = path.join(root, 'electron', 'bundle');
const webDest = path.join(bundleDir, 'web');

fs.rmSync(bundleDir, { recursive: true, force: true });
fs.mkdirSync(webDest, { recursive: true });

await build({
  entryPoints: [path.join(root, 'electron', 'server.ts')],
  outfile: path.join(bundleDir, 'server.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['electron'],
  sourcemap: false,
  minify: true,
});

fs.cpSync(path.join(root, 'dist', 'client'), webDest, { recursive: true });
fs.copyFileSync(
  path.join(root, 'migrations', '0001_init.sql'),
  path.join(bundleDir, '0001_init.sql')
);
fs.copyFileSync(
  path.join(root, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
  path.join(bundleDir, 'sql-wasm.wasm')
);

console.log('Desktop bundle built successfully at', bundleDir);

