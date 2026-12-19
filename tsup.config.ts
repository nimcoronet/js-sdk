import { defineConfig } from 'tsup';

export default defineConfig([
  {
    entry: ['src/index.ts'],
    format: ['esm'],
    dts: true,
    sourcemap: true,
    clean: false,
    target: 'es2022',
    treeshake: false,
    outExtension() {
      return { js: '.mjs' };
    },
  },
  {
    entry: ['src/index.ts'],
    format: ['cjs'],
    dts: true,
    sourcemap: true,
    clean: false,
    target: 'es2022',
    treeshake: false,
    // The PocketBase package only exposes an ESM entry point for bundlers and
    // Node's require(esm); bundle it into the CJS build so require('@nimcoronet/sdk')
    // works on Node 18+.
    noExternal: ['pocketbase'],
    outExtension() {
      return { js: '.cjs' };
    },
  },
]);
