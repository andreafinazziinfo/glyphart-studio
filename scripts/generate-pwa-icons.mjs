// Regenerates the PWA PNG icons from public/icons/icon.svg.
// Usage: npm i --no-save @resvg/resvg-js && node scripts/generate-pwa-icons.mjs
// (resvg is intentionally not a project dependency; the PNGs are committed.)
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const svg = readFileSync(new URL('../public/icons/icon.svg', import.meta.url), 'utf8');
const targets = [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['icon-maskable-512.png', 512], // artwork already sits inside the 80% safe zone, full-bleed background
  ['apple-touch-icon.png', 180],
];
for (const [name, size] of targets) {
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(new URL(`../public/icons/${name}`, import.meta.url), png);
  console.log(name, png.length, 'bytes');
}
