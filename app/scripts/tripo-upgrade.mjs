/**
 * Batch-upgrade COOL CORNER hero 3D props using Tripo CLI (https://studio.tripo3d.ai/cli).
 *
 * Prerequisites:
 *   1. tripo login (already configured in ~/.tripo/config.json)
 *   2. Positive Tripo Open Platform API credit balance (check with `tripo balance`)
 *
 * Usage:
 *   npm run tripo:assets
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modelsDir = path.join(root, 'public', 'models');
const tmpDir = path.join(root, '.tripo-tmp');

const HERO_ASSETS = [
  {
    file: 'patio_umbrella_set.glb',
    prompt:
      'Stylized pastel pink scalloped cafe patio umbrella over a round white marble bistro table with two wooden blush-pink cafe chairs, cozy Japanese minimalist architecture style, clean matte PBR textures, soft colors',
  },
  {
    file: 'street_tree.glb',
    prompt:
      'Stylized urban sidewalk tree in a cream stone planter pit, slender warm wood trunk with lush layered sage-green foliage canopy, architectural diorama style, clean soft PBR colors',
  },
  {
    file: 'vintage_bicycle.glb',
    prompt:
      'Cute vintage Japanese city bicycle in pastel sage green with brown leather saddle and wicker front basket full of cream and pink flowers, stylized clean PBR, cozy cafe prop',
  },
  {
    file: 'rooftop_icecream.glb',
    prompt:
      'Cute stylized giant soft-serve ice cream cone landmark sculpture, golden waffle cone with glossy pastel pink swirl scoop, minimalist modern dessert shop rooftop sign, clean PBR',
  },
  {
    file: 'chef_body.glb',
    prompt:
      'Adorable stylized chibi dessert shop chef character in crisp cream linen apron with pastel pink pocket, sage neckerchief, fluffy pleated white chef toque hat, standing pose, Overcooked Animal Crossing style',
  },
];

const env = {
  ...process.env,
  PATH: `/opt/homebrew/bin:${process.env.PATH || ''}`,
  HTTPS_PROXY: process.env.HTTPS_PROXY || 'http://127.0.0.1:1082',
  HTTP_PROXY: process.env.HTTP_PROXY || 'http://127.0.0.1:1082',
};

const balanceOut = execFileSync('tripo', ['balance'], { env, encoding: 'utf8' });
console.log(balanceOut.trim());
if (/balance:\s*0\s+credits/i.test(balanceOut)) {
  console.error('\nTripo API balance is 0 credits. Claim free console credits or top up at https://platform.tripo3d.ai/ then re-run.');
  process.exit(1);
}

fs.mkdirSync(tmpDir, { recursive: true });
for (const asset of HERO_ASSETS) {
  console.log(`\nGenerating ${asset.file} via Tripo CLI...`);
  const outSub = path.join(tmpDir, asset.file.replace('.glb', ''));
  fs.mkdirSync(outSub, { recursive: true });
  execFileSync('tripo', ['make', asset.prompt, '--for', 'ar-web', '-o', outSub, '--yes', '--no-open'], {
    env,
    stdio: 'inherit',
  });
  const glb = fs.readdirSync(outSub).find((f) => f.endsWith('.glb'));
  if (glb) {
    fs.copyFileSync(path.join(outSub, glb), path.join(modelsDir, asset.file));
    console.log(`Installed Tripo GLB -> public/models/${asset.file}`);
  }
}
