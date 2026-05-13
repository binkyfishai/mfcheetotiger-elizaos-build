#!/usr/bin/env bun
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';

async function build() {
  const start = performance.now();
  console.log('Building eliza-cheeto...');

  if (existsSync('dist')) {
    await rm('dist', { recursive: true, force: true });
  }

  const result = await Bun.build({
    entrypoints: ['./src/index.ts'],
    outdir: './dist',
    target: 'node',
    format: 'esm',
    sourcemap: true,
    minify: false,
    external: [
      'dotenv',
      'fs',
      'path',
      'https',
      'node:*',
      '@elizaos/core',
      '@elizaos/plugin-bootstrap',
      '@elizaos/plugin-sql',
      '@elizaos/plugin-solana',
      '@elizaos/cli',
      'zod',
    ],
    naming: { entry: '[dir]/[name].[ext]' },
  });

  if (!result.success) {
    console.error('Build failed:', result.logs);
    process.exit(1);
  }

  const elapsed = ((performance.now() - start) / 1000).toFixed(2);
  console.log(`Build complete (${elapsed}s)`);
}

build();
