import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const atlasDir = path.resolve(root, '..', 'fruit-atlas');
const outDir = path.join(root, 'public', 'atlas');
const thumbsDir = path.join(outDir, 'thumbs');

const ENGLISH_NAMES = {
  strawberry: 'Strawberry',
  mango: 'Mango',
  apple: 'Apple',
  pear: 'Pear',
  watermelon: 'Watermelon',
  persimmon: 'Persimmon',
  fig: 'Fig',
  plum: 'Plum',
  lemon: 'Lemon',
  grape: 'Grape',
  pineapple: 'Pineapple',
  banana: 'Banana',
  tomato: 'Tomato',
  mandarin: 'Mandarin',
  peach: 'Peach',
  melon: 'Melon',
  pomegranate: 'Pomegranate',
  lime: 'Lime',
  dragonfruit: 'Dragon Fruit',
  passionfruit: 'Passion Fruit',
  lychee: 'Lychee',
  carambola: 'Starfruit',
  cherry: 'Cherry',
  loquat: 'Loquat',
  sapodilla: 'Sapodilla',
  jackfruit: 'Jackfruit',
  coconut: 'Coconut',
  raspberry: 'Raspberry',
  jujube: 'Chinese Jujube',
  kiwifruit: 'Kiwifruit',
  papaya: 'Papaya',
  apricot: 'Apricot',
  gooseberry: 'Gooseberry',
  date_palm: 'Date',
  kumquat: 'Kumquat',
  sweet_orange: 'Sweet Orange',
  bayberry: 'Bayberry (Yangmei)',
  durian: 'Durian',
  annona: 'Sugar Apple',
  jaboticaba: 'Jaboticaba',
  longan: 'Longan',
  rambutan: 'Rambutan',
  pomelo: 'Pomelo',
  guava: 'Guava',
  wax_apple: 'Wax Apple',
  prickly_pear: 'Prickly Pear',
  mulberry: 'Mulberry',
  blueberry: 'Blueberry',
  sea_buckthorn: 'Sea Buckthorn',
  hawthorn: 'Hawthorn',
  cranberry: 'Cranberry',
  currant: 'Currant',
  blackberry: 'Blackberry',
  grapefruit: 'Grapefruit',
  garcinia: 'Mangosteen',
  pepino: 'Pepino Melon',
  tamarillo: 'Tamarillo',
  avocado: 'Avocado',
  cacao: 'Cacao',
  breadfruit: 'Breadfruit',
  white_sapote: 'White Sapote',
  canistel: 'Canistel',
  feijoa: 'Feijoa',
  quince: 'Quince',
  tamarind: 'Tamarind',
  citron: 'Citron',
  acerola: 'Acerola Cherry',
  cashew_apple: 'Cashew Apple',
  salak: 'Snake Fruit (Salak)',
  mamey_sapote: 'Mamey Sapote',
  star_apple: 'Star Apple',
  cherimoya_cultivar: 'Cherimoya',
  tomatillo: 'Tomatillo',
  coffee_cherry: 'Coffee Cherry',
  haskap: 'Haskap Berry',
};

// Family-level prep styles, flesh palettes (for green/thick-skinned fruits whose milkshakes
// reflect their inner flesh rather than outer rind), and sensory attributes (0..100).
const FAMILY_META = {
  strawberry:        { prep: 'berry',    flesh: ['#e88d92', '#f1aba6', '#d97178'], flavor: [78, 42, 34, 82, 12] },
  mango:             { prep: 'stone',    flesh: ['#f3b744', '#f7ca62', '#e89d2f'], flavor: [88, 28, 68, 66, 22] },
  apple:             { prep: 'slice',    flesh: ['#f4ecd1', '#ebe0ba', '#f9f3e0'], flavor: [72, 38, 25, 86, 10] },
  pear:              { prep: 'slice',    flesh: ['#f2edd6', '#e6dfbe', '#faf6e4'], flavor: [74, 24, 30, 88, 12] },
  watermelon:        { prep: 'melon',    flesh: ['#e65c66', '#ef7981', '#d64450'], flavor: [82, 14, 15, 96, 14] },
  persimmon:         { prep: 'slice',    flesh: ['#e6883c', '#f0a054', '#d8722c'], flavor: [86, 12, 62, 48, 35] },
  fig:               { prep: 'berry',    flesh: ['#c46978', '#d6838d', '#a85164'], flavor: [84, 18, 56, 46, 48] },
  plum:              { prep: 'stone',    flesh: ['#d97b6c', '#e69882', '#c56058'], flavor: [70, 56, 36, 74, 26] },
  lemon:             { prep: 'citrus',   flesh: ['#f4e486', '#faf0a8', '#e6d268'], flavor: [22, 96, 14, 94, 20] },
  grape:             { prep: 'berry',    flesh: ['#96689e', '#b084b8', '#7d5086'], flavor: [82, 34, 22, 82, 16] },
  pineapple:         { prep: 'tropical', flesh: ['#f4d158', '#fae17c', '#e5bd3c'], flavor: [80, 62, 24, 88, 28] },
  banana:            { prep: 'tropical', flesh: ['#f5e8ba', '#efe0a8', '#fbf2cf'], flavor: [86, 10, 92, 42, 12] },
  tomato:            { prep: 'slice',    flesh: ['#df6252', '#ea7e6e', '#c94c3e'], flavor: [44, 52, 26, 78, 52] },
  mandarin:          { prep: 'citrus',   flesh: ['#f29d38', '#f7b259', '#e38824'], flavor: [76, 46, 20, 90, 16] },
  peach:             { prep: 'stone',    flesh: ['#f5c29b', '#fad4b4', '#e8ac82'], flavor: [82, 28, 46, 80, 18] },
  melon:             { prep: 'melon',    flesh: ['#cce398', '#dcf0ad', '#f4b576'], flavor: [84, 14, 34, 92, 22] },
  pomegranate:       { prep: 'berry',    flesh: ['#c94558', '#dc6070', '#ad3346'], flavor: [66, 64, 16, 84, 42] },
  lime:              { prep: 'citrus',   flesh: ['#c4df7e', '#d6ec9a', '#aecf62'], flavor: [20, 94, 14, 96, 26] },
  dragonfruit:       { prep: 'tropical', flesh: ['#d6568b', '#e678a6', '#f2edf0'], flavor: [64, 24, 44, 84, 56] },
  passionfruit:      { prep: 'tropical', flesh: ['#f0b238', '#f7c85c', '#df9b22'], flavor: [60, 86, 28, 86, 58] },
  lychee:            { prep: 'berry',    flesh: ['#f4eee8', '#ebe2da', '#faf6f2'], flavor: [88, 22, 32, 86, 46] },
  carambola:         { prep: 'slice',    flesh: ['#ebd96a', '#f4e688', '#d9c44e'], flavor: [56, 54, 18, 88, 60] },
  cherry:            { prep: 'berry',    flesh: ['#b53d4c', '#ca5664', '#9a2d3c'], flavor: [76, 44, 26, 80, 22] },
  loquat:            { prep: 'stone',    flesh: ['#f0ae58', '#f6c278', '#de9840'], flavor: [72, 40, 34, 78, 48] },
  sapodilla:         { prep: 'tropical', flesh: ['#c8986b', '#d8ae82', '#b38256'], flavor: [90, 10, 74, 38, 68] },
  jackfruit:         { prep: 'tropical', flesh: ['#f2c44c', '#f8d66e', '#e0ae34'], flavor: [90, 16, 64, 48, 74] },
  coconut:           { prep: 'tropical', flesh: ['#f6f3eb', '#ece7db', '#ffffff'], flavor: [62, 8, 86, 74, 32] },
  raspberry:         { prep: 'berry',    flesh: ['#d84e68', '#e66c82', '#be3852'], flavor: [68, 64, 28, 84, 24] },
  jujube:            { prep: 'stone',    flesh: ['#e8dfb8', '#f0e9ca', '#d8cca0'], flavor: [78, 18, 26, 72, 50] },
  kiwifruit:         { prep: 'slice',    flesh: ['#96c954', '#add86e', '#7fb23e'], flavor: [66, 62, 32, 88, 30] },
  papaya:            { prep: 'melon',    flesh: ['#f28c54', '#f8a572', '#e0743c'], flavor: [80, 16, 66, 62, 44] },
  apricot:           { prep: 'stone',    flesh: ['#f2ad5a', '#f8c17a', '#e29640'], flavor: [74, 44, 42, 76, 30] },
  gooseberry:        { prep: 'berry',    flesh: ['#c9dc7e', '#dae99c', '#b4c964'], flavor: [48, 76, 20, 84, 58] },
  date_palm:         { prep: 'stone',    flesh: ['#b57d4c', '#c89262', '#9c6638'], flavor: [96, 8, 72, 28, 52] },
  kumquat:           { prep: 'citrus',   flesh: ['#f2a33a', '#f8b95c', '#e08d22'], flavor: [60, 68, 20, 88, 44] },
  sweet_orange:      { prep: 'citrus',   flesh: ['#f4a036', '#f9b658', '#e48a20'], flavor: [76, 48, 20, 92, 14] },
  bayberry:          { prep: 'berry',    flesh: ['#a6344c', '#bf4d64', '#8c243a'], flavor: [68, 58, 24, 84, 54] },
  durian:            { prep: 'tropical', flesh: ['#f4dc7a', '#fae89b', '#e5c95e'], flavor: [88, 10, 96, 20, 98] },
  annona:            { prep: 'tropical', flesh: ['#f3efe0', '#e8e2ce', '#faf7ec'], flavor: [90, 14, 84, 44, 72] },
  jaboticaba:        { prep: 'berry',    flesh: ['#c9b2c6', '#dcc8da', '#9c6496'], flavor: [76, 38, 34, 76, 78] },
  longan:            { prep: 'berry',    flesh: ['#f1eadb', '#e6decb', '#f8f3e8'], flavor: [86, 14, 30, 78, 52] },
  rambutan:          { prep: 'berry',    flesh: ['#f5f0ea', '#ebe4dc', '#fbf8f4'], flavor: [84, 24, 30, 82, 60] },
  pomelo:            { prep: 'citrus',   flesh: ['#f2b8a8', '#f6d8a2', '#e89d8c'], flavor: [64, 54, 18, 90, 38] },
  guava:             { prep: 'slice',    flesh: ['#f09ea2', '#f7b8ba', '#e8d8b0'], flavor: [74, 34, 52, 76, 46] },
  wax_apple:         { prep: 'slice',    flesh: ['#f4e6e6', '#ebd5d6', '#faf2f2'], flavor: [66, 22, 16, 94, 54] },
  prickly_pear:      { prep: 'tropical', flesh: ['#d95674', '#ea728e', '#c23e5c'], flavor: [72, 26, 36, 80, 74] },
  mulberry:          { prep: 'berry',    flesh: ['#7b3d6e', '#945286', '#612b56'], flavor: [78, 36, 30, 74, 46] },
  blueberry:         { prep: 'berry',    flesh: ['#6d76b8', '#8690ce', '#565fa0'], flavor: [74, 36, 32, 82, 18] },
  sea_buckthorn:     { prep: 'berry',    flesh: ['#f29d32', '#f8b454', '#df861c'], flavor: [36, 88, 28, 86, 70] },
  hawthorn:          { prep: 'berry',    flesh: ['#d95e54', '#e87a70', '#c2463c'], flavor: [54, 72, 34, 76, 48] },
  cranberry:         { prep: 'berry',    flesh: ['#c93e4e', '#de5868', '#ae2a3a'], flavor: [34, 86, 20, 86, 30] },
  currant:           { prep: 'berry',    flesh: ['#8c3c68', '#a65480', '#702850'], flavor: [52, 78, 22, 82, 54] },
  blackberry:        { prep: 'berry',    flesh: ['#684074', '#82568e', '#4f2c5a'], flavor: [72, 46, 34, 78, 24] },
  grapefruit:        { prep: 'citrus',   flesh: ['#ef7e76', '#f79c94', '#dc645c'], flavor: [48, 78, 18, 92, 28] },
  garcinia:          { prep: 'tropical', flesh: ['#f7f3ed', '#ede7de', '#ffffff'], flavor: [84, 36, 46, 84, 66] },
  pepino:            { prep: 'melon',    flesh: ['#f2dc8e', '#f8e8ab', '#e2c872'], flavor: [70, 20, 38, 84, 68] },
  tamarillo:         { prep: 'slice',    flesh: ['#df6e4e', '#ec8868', '#c85638'], flavor: [50, 72, 34, 74, 76] },
  avocado:           { prep: 'stone',    flesh: ['#c2d37c', '#d4e196', '#b0c368'], flavor: [38, 12, 98, 54, 24] },
  cacao:             { prep: 'tropical', flesh: ['#98664e', '#b07c62', '#7e4e38'], flavor: [58, 22, 82, 26, 78] },
  breadfruit:        { prep: 'tropical', flesh: ['#f2e7bd', '#e8daaa', '#faf2d2'], flavor: [48, 10, 84, 32, 82] },
  white_sapote:      { prep: 'stone',    flesh: ['#f2edd0', '#e6dfb8', '#faf6e2'], flavor: [86, 12, 86, 44, 78] },
  canistel:          { prep: 'tropical', flesh: ['#f2b83e', '#f8cb60', '#e0a224'], flavor: [84, 8, 92, 24, 86] },
  feijoa:            { prep: 'tropical', flesh: ['#e4e8c4', '#eff2d6', '#d2d8ae'], flavor: [74, 48, 40, 84, 74] },
  quince:            { prep: 'slice',    flesh: ['#ebd994', '#f4e6b0', '#dac478'], flavor: [46, 66, 32, 72, 66] },
  tamarind:          { prep: 'tropical', flesh: ['#a6623c', '#bc7850', '#8c4c2a'], flavor: [64, 82, 54, 52, 74] },
  citron:            { prep: 'citrus',   flesh: ['#f3e796', '#faf1b4', '#e4d578'], flavor: [26, 86, 16, 90, 68] },
  acerola:           { prep: 'berry',    flesh: ['#e25654', '#ef7270', '#ca3e3c'], flavor: [52, 82, 22, 88, 64] },
  cashew_apple:      { prep: 'tropical', flesh: ['#f0c66c', '#f7d88c', '#dfb050'], flavor: [72, 46, 36, 76, 80] },
  salak:             { prep: 'tropical', flesh: ['#efe4c8', '#e4d6b4', '#f7efda'], flavor: [72, 42, 30, 74, 84] },
  mamey_sapote:      { prep: 'stone',    flesh: ['#df7852', '#ec926e', '#c8603c'], flavor: [88, 10, 86, 34, 82] },
  star_apple:        { prep: 'slice',    flesh: ['#e8dcf0', '#d8c4e4', '#f4eef8'], flavor: [82, 16, 70, 56, 78] },
  cherimoya_cultivar:{ prep: 'tropical', flesh: ['#f4f0e0', '#eae4ce', '#faf7ec'], flavor: [88, 18, 90, 48, 74] },
  tomatillo:         { prep: 'slice',    flesh: ['#b8d474', '#cae28e', '#a2c05c'], flavor: [34, 72, 24, 84, 78] },
  coffee_cherry:     { prep: 'berry',    flesh: ['#cf5852', '#e0726c', '#b4423c'], flavor: [66, 34, 30, 64, 86] },
  haskap:            { prep: 'berry',    flesh: ['#66549c', '#7e6cb4', '#503e84'], flavor: [62, 68, 28, 84, 72] },
};

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
function mixHex(a, b, t) {
  const ca = hexToRgb(a), cb = hexToRgb(b);
  return rgbToHex([ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t]);
}

function deriveFleshColors(asset, familyMeta) {
  const d = asset.design || {};
  const skin = Array.isArray(d.palette) && d.palette.length > 0 ? d.palette : ['#d9886c', '#e6a084'];
  if (Array.isArray(d.flesh) && d.flesh.length > 0) {
    return d.flesh.slice(0, 3);
  }
  const baseFlesh = familyMeta?.flesh || skin.slice(0, 3);
  // Subtle per-cultivar tint so cultivars within the same family still have unique milkshake shades!
  const tintSrc = (Array.isArray(d.blush) && d.blush[0]) || skin[Math.floor(skin.length / 2)] || baseFlesh[0];
  const blendWeight = ['berry', 'citrus'].includes(familyMeta?.prep) ? 0.38 : 0.18;
  return baseFlesh.map((c) => mixHex(c, tintSrc, blendWeight));
}

function buildIndex() {
  const raw = JSON.parse(fs.readFileSync(path.join(atlasDir, 'catalog.json'), 'utf8'));
  const groups = raw.groups.map((g) => {
    const meta = FAMILY_META[g.id] || { prep: 'slice', flesh: ['#e8a882', '#f2c09e', '#d6906a'], flavor: [70, 35, 40, 75, 40] };
    return {
      id: g.id,
      zh: g.name,
      en: ENGLISH_NAMES[g.id] || g.id.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
      scientific: g.scientific,
      prep: meta.prep,
    };
  });

  const fruits = raw.assets.map((a) => {
    const meta = FAMILY_META[a.fruit] || { prep: 'slice', flesh: ['#e8a882', '#f2c09e', '#d6906a'], flavor: [70, 35, 40, 75, 40] };
    const skin = Array.isArray(a.design?.palette) && a.design.palette.length > 0
      ? a.design.palette.slice(0, 4)
      : meta.flesh;
    const flesh = deriveFleshColors(a, meta);
    // Tiny deterministic cultivar flavor variation (-6..+6) so every cultivar feels distinct
    let hash = 0;
    for (let i = 0; i < a.id.length; i++) hash = (hash * 31 + a.id.charCodeAt(i)) | 0;
    const jitter = (idx) => (((Math.abs(hash >> (idx * 3)) % 13) - 6));
    const clamp = (v) => Math.max(5, Math.min(99, v));
    return {
      id: a.id,
      family: a.fruit,
      name: a.name,
      shape: a.shape,
      ripe: a.ripe,
      skinNote: a.skin,
      note: a.note,
      prep: meta.prep,
      skin,
      flesh,
      flavor: {
        sweet: clamp(meta.flavor[0] + jitter(0)),
        tart: clamp(meta.flavor[1] + jitter(1)),
        creamy: clamp(meta.flavor[2] + jitter(2)),
        fresh: clamp(meta.flavor[3] + jitter(3)),
        exotic: clamp(meta.flavor[4] + jitter(4)),
      },
    };
  });

  fs.mkdirSync(outDir, { recursive: true });
  const payload = { version: raw.version, count: fruits.length, groups, fruits };
  const outPath = path.join(outDir, 'catalog-index.json');
  fs.writeFileSync(outPath, JSON.stringify(payload));
  console.log(`Wrote ${fruits.length} fruits / ${groups.length} families -> ${outPath} (${(fs.statSync(outPath).size / 1024).toFixed(1)} KB)`);
  return fruits;
}

async function generateThumbs(fruits) {
  fs.mkdirSync(thumbsDir, { recursive: true });
  const cwebpBin = fs.existsSync('/opt/homebrew/bin/cwebp') ? '/opt/homebrew/bin/cwebp' : 'cwebp';
  const todo = fruits.filter((f) => !fs.existsSync(path.join(thumbsDir, `${f.id}.webp`)));
  if (todo.length === 0) {
    console.log('All 456 WebP thumbnails already exist.');
    return;
  }
  const concurrency = Math.max(2, Math.min(8, os.cpus().length));
  let idx = 0;
  let ok = 0;
  const worker = async () => {
    while (idx < todo.length) {
      const f = todo[idx++];
      const src = path.join(atlasDir, 'previews', `${f.id}.png`);
      const dst = path.join(thumbsDir, `${f.id}.webp`);
      if (!fs.existsSync(src)) continue;
      await new Promise((resolve, reject) => {
        execFile(cwebpBin, ['-quiet', '-crop', '150', '90', '600', '600', '-resize', '160', '160', '-q', '78', src, '-o', dst], (err) => {
          if (err) reject(err);
          else { ok++; resolve(); }
        });
      });
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  const totalBytes = fruits.reduce((acc, f) => {
    const p = path.join(thumbsDir, `${f.id}.webp`);
    return acc + (fs.existsSync(p) ? fs.statSync(p).size : 0);
  }, 0);
  console.log(`Generated ${ok} WebP thumbnails -> ${thumbsDir} (total ${(totalBytes / 1024 / 1024).toFixed(2)} MB)`);
}

const fruits = buildIndex();
await generateThumbs(fruits);
