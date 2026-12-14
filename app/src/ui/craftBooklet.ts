import { thumbUrl } from '../catalog/atlas.ts';
import { encodeQR } from '../engine/qr.ts';
import { encodeMixToParams } from '../simulation/engine.ts';
import type { AtlasIndex, Locale, MixConfig, SimulationResult } from '../types.ts';
import { storePhotos } from './bookletPhotos.ts';

export { loadBookletPhotos } from './bookletPhotos.ts';
export type BookletTheme = 'cream' | 'sage' | 'rose' | 'espresso';
export type CraftStepKind = 'harvest' | 'rinse' | 'slice' | 'base' | 'blend' | 'pour';

export interface ProcessStepPhoto {
  step: CraftStepKind;
  labelZh: string;
  labelEn: string;
  detailZh: string;
  detailEn: string;
  timeStr: string;
  snapshotUrl: string;
  fruitId?: string;
}

export interface SavedBookletRecord {
  id: string;
  no: number;
  title: string;
  author: string;
  note: string;
  config: MixConfig;
  colors: string[];
  garnishColor: string;
  stepCount: number;
  createdAt: number;
  theme: BookletTheme;
}

export interface BookletOptions {
  atlas: AtlasIndex;
  config: MixConfig;
  sim: SimulationResult;
  locale: Locale;
  heroSnapshot: string;
  steps: ProcessStepPhoto[];
  customTitle: string;
  author: string;
  note: string;
  issueNo: number;
  createdAt?: number;
  theme?: BookletTheme;
}

const GALLERY_KEY = 'cool-corner-creations-v1';
const GALLERY_LIMIT = 24;

/** Call after saveBookletRecord so a failed or evicted record never leaves orphaned photos. */
export function saveBookletPhotos(id: string, heroSnapshot: string, steps: ProcessStepPhoto[]): Promise<void> {
  return storePhotos(id, { heroSnapshot, steps: [...steps] }, () => loadSavedBooklets().map((r) => r.id));
}

export function loadSavedBooklets(): SavedBookletRecord[] {
  try {
    const raw = window.localStorage?.getItem(GALLERY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, GALLERY_LIMIT).map((r) => ({
      id: String(r.id ?? `b-${Date.now()}`),
      no: Number(r.no ?? 1),
      title: String(r.title ?? 'COOL Corner Special'),
      author: String(r.author ?? ''),
      note: String(r.note ?? ''),
      config: r.config,
      colors: Array.isArray(r.colors) ? r.colors : ['#f2b8b5', '#f7d8b5', '#9dbd8b'],
      garnishColor: String(r.garnishColor ?? '#f29b9b'),
      stepCount: Number(r.stepCount ?? 0),
      createdAt: Number(r.createdAt ?? Date.now()),
      theme: Object.prototype.hasOwnProperty.call(BOOKLET_THEMES,r.theme) ? r.theme : 'cream',
    }));
  } catch {
    return [];
  }
}

export function saveBookletRecord(record: SavedBookletRecord): SavedBookletRecord[] {
  const list = [record, ...loadSavedBooklets().filter((r) => r.id !== record.id)].slice(0, GALLERY_LIMIT);
  try {
    window.localStorage?.setItem(GALLERY_KEY, JSON.stringify(list));
  } catch {}
  return list;
}

interface ThemePalette {
  bg: string;
  spine: string;
  ink: string;
  sub: string;
  muted: string;
  line: string;
  chipBg: string;
  radarStroke: string;
  photoBg: string;
}

const BOOKLET_THEMES: Record<BookletTheme, ThemePalette> = {
  cream: {
    bg: '#faf5ec',
    spine: 'rgba(60, 48, 36, 0.08)',
    ink: '#24342b',
    sub: '#48584d',
    muted: '#7d8a7f',
    line: 'rgba(54, 79, 62, 0.16)',
    chipBg: '#f1eadc',
    radarStroke: 'rgba(54, 79, 62, 0.16)',
    photoBg: '#e7dfd2',
  },
  sage: {
    bg: '#eef4eb',
    spine: 'rgba(34, 58, 42, 0.09)',
    ink: '#1f3629',
    sub: '#3f5747',
    muted: '#6c8272',
    line: 'rgba(42, 74, 54, 0.16)',
    chipBg: '#e1ebd9',
    radarStroke: 'rgba(42, 74, 54, 0.16)',
    photoBg: '#dae5d4',
  },
  rose: {
    bg: '#fbf1ef',
    spine: 'rgba(92, 48, 54, 0.09)',
    ink: '#3a282a',
    sub: '#654a4d',
    muted: '#96787b',
    line: 'rgba(110, 62, 66, 0.16)',
    chipBg: '#f4e3df',
    radarStroke: 'rgba(110, 62, 66, 0.16)',
    photoBg: '#eedcd8',
  },
  espresso: {
    bg: '#23201e',
    spine: 'rgba(0, 0, 0, 0.28)',
    ink: '#fbf4e8',
    sub: '#ded3c3',
    muted: '#a49889',
    line: 'rgba(250, 236, 214, 0.18)',
    chipBg: '#322d29',
    radarStroke: 'rgba(250, 236, 214, 0.22)',
    photoBg: '#191716',
  },
};

export function buildShareableRecipeUrl(config: MixConfig, atlas: AtlasIndex, locale: Locale): string {
  const query = encodeMixToParams(config, locale, atlas);
  const origin =
    typeof window !== 'undefined' && window.location.protocol.startsWith('http')
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://furinaaa-cancan.github.io/voxel-cold-workshop/';
  return `${origin}?${query}`;
}

export function buildCompactQrUrl(config: MixConfig, atlas: AtlasIndex): string {
  const query = encodeMixToParams(config, undefined, atlas);
  return `https://furinaaa-cancan.github.io/voxel-cold-workshop/?${query}`;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const scale = Math.max(w / img.width, h / img.height);
  const dw = img.width * scale;
  const dh = img.height * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function drawCornerMonogram(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.8;
  ctx.beginPath();
  ctx.arc(30.8, 32, 17, 0.21 * Math.PI, 1.79 * Math.PI);
  ctx.stroke();
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(36, 24.5);
  ctx.lineTo(43.8, 29);
  ctx.lineTo(43.8, 38);
  ctx.lineTo(36, 42.5);
  ctx.lineTo(28.2, 38);
  ctx.lineTo(28.2, 29);
  ctx.closePath();
  ctx.stroke();
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(28.2, 29);
  ctx.lineTo(36, 33.5);
  ctx.lineTo(43.8, 29);
  ctx.moveTo(36, 33.5);
  ctx.lineTo(36, 42.5);
  ctx.stroke();
  ctx.restore();
}

function drawPageShell(
  ctx: CanvasRenderingContext2D,
  th: ThemePalette,
  pageNum: string,
  sectionLabel: string,
): void {
  // Archival paper stock
  ctx.fillStyle = th.bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle bound-booklet spine shading along the left edge
  const spineGrad = ctx.createLinearGradient(0, 0, 24, 0);
  spineGrad.addColorStop(0, th.spine);
  spineGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(0, 0, 24, H);

  // Museum hairline inner frame
  ctx.strokeStyle = th.line;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(30, 30, W - 60, H - 60);

  // Subtle footer folio
  ctx.fillStyle = th.muted;
  ctx.font = `500 17px ${sans}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(sectionLabel, 58, H - 52);

  ctx.textAlign = 'right';
  ctx.font = `400 17px ${mono}`;
  ctx.fillText(pageNum, W - 58, H - 52);
}

function drawFlavorRadar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sim: SimulationResult,
  zh: boolean,
  th: ThemePalette,
): void {
  const axes: Array<[string, number]> = [
    [zh ? '甜度' : 'SWEET', sim.flavor.sweet],
    [zh ? '果酸' : 'TART', sim.flavor.tart],
    [zh ? '绵密' : 'CREAMY', sim.flavor.creamy],
    [zh ? '清爽' : 'FRESH', sim.flavor.fresh],
    [zh ? '风味' : 'EXOTIC', sim.flavor.exotic],
  ];

  ctx.strokeStyle = th.radarStroke;
  ctx.lineWidth = 1.4;
  for (const ring of [0.35, 0.68, 1.0]) {
    ctx.beginPath();
    axes.forEach((_, idx) => {
      const a = -Math.PI / 2 + (idx / 5) * Math.PI * 2;
      const px = cx + Math.cos(a) * radius * ring;
      const py = cy + Math.sin(a) * radius * ring;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
  }

  ctx.fillStyle = th.sub;
  ctx.font = `600 18px ${sans}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  axes.forEach(([label], idx) => {
    const a = -Math.PI / 2 + (idx / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
    ctx.stroke();
    ctx.fillText(label, cx + Math.cos(a) * (radius + 36), cy + Math.sin(a) * (radius + 24));
  });

  ctx.beginPath();
  axes.forEach(([, val], idx) => {
    const a = -Math.PI / 2 + (idx / 5) * Math.PI * 2;
    const k = val / 100;
    const px = cx + Math.cos(a) * radius * k;
    const py = cy + Math.sin(a) * radius * k;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fillStyle = `${sim.colors[1]}66`;
  ctx.fill();
  ctx.strokeStyle = sim.colors[2] ?? '#4d6b5a';
  ctx.lineWidth = 2.8;
  ctx.stroke();
}

// Four white modules around an integer grid keep the QR edges crisp in PNG exports.
function drawQrBlock(ctx: CanvasRenderingContext2D, cx: number, cy: number, url: string): boolean {
  if (new TextEncoder().encode(url).length > 100) return false;
  const matrix = encodeQR(url);
  const n = matrix.length;
  const cell = Math.floor(390 / (n + 8));
  const size = (n + 8) * cell;
  const x = Math.round(cx - size / 2);
  const y = Math.round(cy - size / 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#1f2e25';
  matrix.forEach((row, r) => row.forEach((dark, c) => {
    if (dark) ctx.fillRect(x + (c + 4) * cell, y + (r + 4) * cell, cell, cell);
  }));
  return true;
}

const W = 900;
const H = 1240;
const inset = 58;
const innerW = W - inset * 2;
const serif = '"Fraunces", "Noto Serif SC", "Songti SC", Georgia, serif';
const sans = '"Plus Jakarta Sans", "Noto Sans SC", sans-serif';
const mono = 'ui-monospace, "SFMono-Regular", Menlo, monospace';

// The editor accepts 28 title characters and 54 note characters. Balance a
// second line at a word or CJK boundary instead of squeezing text into one row.
function drawCaption(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  width: number,
  lineHeight: number,
): void {
  if (ctx.measureText(text).width <= width) {
    ctx.fillText(text, x, y);
    return;
  }
  const chars = [...text];
  let split = Math.floor(chars.length / 2);
  let shortest = Infinity;
  for (let i = 1; i < chars.length; i++) {
    if (/[a-z0-9]/i.test(chars[i - 1]) && /[a-z0-9]/i.test(chars[i])) continue;
    if (/[。，、）！？」”.,!?]/.test(chars[i]) || /[（「“]/.test(chars[i - 1])) continue;
    const longest = Math.max(
      ctx.measureText(chars.slice(0, i).join('').trim()).width,
      ctx.measureText(chars.slice(i).join('').trim()).width,
    );
    if (longest < shortest) {
      shortest = longest;
      split = i;
    }
  }
  ctx.fillText(chars.slice(0, split).join('').trim(), x, y - lineHeight / 2, width);
  ctx.fillText(chars.slice(split).join('').trim(), x, y + lineHeight / 2, width);
}

function drawPalette(
  ctx: CanvasRenderingContext2D,
  colors: string[],
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const gap = 4;
  const cell = (width + gap) / colors.length;
  colors.forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + i * cell, y, cell - gap, height);
  });
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement | null,
  x: number,
  y: number,
  width: number,
  height: number,
  th: ThemePalette,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  if (image) {
    drawCoverImage(ctx, image, x, y, width, height);
  } else {
    ctx.fillStyle = th.photoBg;
    ctx.fillRect(x, y, width, height);
    drawCornerMonogram(ctx, x + width / 2 - 36, y + height / 2 - 36, 1.1, th.muted);
  }
  ctx.restore();
}

function drawContactSheet(
  ctx: CanvasRenderingContext2D,
  steps: ProcessStepPhoto[],
  images: (HTMLImageElement | null)[],
  colors: string[],
  zh: boolean,
  th: ThemePalette,
): void {
  if (steps.length === 0) {
    ctx.textAlign = 'center';
    drawCornerMonogram(ctx, 389, 442, 1.9, th.muted);
    ctx.fillStyle = th.ink;
    ctx.font = `600 34px ${serif}`;
    ctx.fillText(zh ? '这本小册子没有留存过程照片' : 'No process photos in this edition', W / 2, 618, innerW);
    ctx.fillStyle = th.sub;
    ctx.font = `500 23px ${sans}`;
    ctx.fillText(
      zh ? '从选果到装杯，制作时会自动拍下每一步。' : 'Each step is photographed as you make a drink.',
      W / 2, 676, innerW,
    );
    drawPalette(ctx, colors, 328, 766, 244, 14);
    return;
  }

  // Pair exposures. An unpaired final photo gets the full last row.
  const singleColumn = steps.length <= 2;
  const rows = singleColumn ? steps.length : Math.ceil(steps.length / 2);
  const rowH = Math.floor(990 / rows);
  steps.forEach((step, i) => {
    const wide = !singleColumn && i === steps.length - 1 && i % 2 === 0;
    const x = inset + (singleColumn ? 0 : (i % 2) * 404);
    const y = 172 + (singleColumn ? i : Math.floor(i / 2)) * rowH;
    const img = images[i];
    const aspect = img ? img.width / img.height : 16 / 9;
    const w = singleColumn ? innerW : wide ? Math.max(340, Math.min(472, Math.round(274 * aspect))) : 380;
    const h = wide ? 274 : Math.min(632, rowH - 128);
    drawFrame(ctx, img, x, y, w, h, th);

    const left = wide ? x + w + 28 : x;
    const right = wide ? W - inset : x + w;
    const labelY = wide ? y + 40 : y + h + 31;
    ctx.textAlign = 'left';
    ctx.fillStyle = th.sub;
    ctx.font = `500 19px ${mono}`;
    ctx.fillText(`0${i + 1}`, left, labelY);
    ctx.textAlign = 'right';
    ctx.fillText(step.timeStr, right, labelY, 84);

    ctx.textAlign = 'left';
    ctx.fillStyle = th.ink;
    ctx.font = `600 ${wide ? 36 : 26}px ${serif}`;
    ctx.fillText(zh ? step.labelZh : step.labelEn, left + (wide ? 0 : 44), labelY + (wide ? 58 : 0), right - left - (wide ? 0 : 132));

    ctx.fillStyle = th.sub;
    ctx.font = `500 ${wide ? 21 : 19}px ${sans}`;
    const detail = zh ? step.detailZh : step.detailEn;
    const detailY = wide ? labelY + 121 : labelY + (ctx.measureText(detail).width > w ? 47 : 35);
    drawCaption(ctx, detail, left, detailY, right - left, wide ? 32 : 25);
    if (wide) drawPalette(ctx, colors, left, y + 230, right - left, 13);
  });
}

// A later page selection must win even when an earlier photo is still decoding.
const currentRender = new WeakMap<HTMLCanvasElement, symbol>();

export async function renderBookletPage(
  canvas: HTMLCanvasElement,
  opts: BookletOptions,
  pageIndex: 0 | 1 | 2 | 3,
): Promise<void> {
  const token = Symbol();
  currentRender.set(canvas, token);
  const { sim, steps } = opts;
  const heroUrl = opts.heroSnapshot || steps.find((step) => step.step === 'pour')?.snapshotUrl || '';
  const hero = pageIndex === 0 ? await loadImage(heroUrl) : null;
  const fruitImages = pageIndex === 1 || (pageIndex === 0 && !hero)
    ? await Promise.all(sim.resolvedFruits.map(({ entry }) => loadImage(thumbUrl(entry.id))))
    : [];
  const frames = pageIndex === 2 ? await Promise.all(steps.map((step) => loadImage(step.snapshotUrl))) : [];
  if (currentRender.get(canvas) !== token) return;

  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const zh = opts.locale === 'zh';
  const th = BOOKLET_THEMES[opts.theme ?? 'cream'];
  const issue = `NO. ${String(opts.issueNo).padStart(3, '0')}`;
  const date = new Date(opts.createdAt ?? Date.now());
  const dateStr = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((v) => String(v).padStart(2, '0')).join('.');
  const title = opts.customTitle.trim() || (zh ? sim.titleZh : sim.titleEn);
  const author = opts.author.trim() || (zh ? '街角调饮师' : 'Corner Barista');
  const note = opts.note.trim() || (zh ? sim.tastingNoteZh : sim.tastingNoteEn);
  const texture = zh ? sim.texture.zh : sim.texture.en;
  const base = zh ? sim.base.zh : sim.base.en;
  const section = [
    zh ? '街角手作小册子' : 'Craft journal',
    zh ? '原料与风味' : 'Ingredients & flavor',
    zh ? '制作过程' : 'Making the drink',
    zh ? '配方分享' : 'Share the recipe',
  ][pageIndex];
  drawPageShell(ctx, th, `0${pageIndex + 1} / 04`, `COOL Corner    /    ${section}`);

  if (pageIndex === 0) {
    drawCornerMonogram(ctx, 45, 38, 1.16, th.ink);
    ctx.textAlign = 'left';
    ctx.fillStyle = th.ink;
    ctx.font = `700 45px ${serif}`;
    ctx.fillText('COOL Corner', 116, 78);
    ctx.textAlign = 'right';
    ctx.font = `500 21px ${mono}`;
    ctx.fillText(issue, W - inset, 62);
    ctx.fillStyle = th.sub;
    ctx.font = `400 18px ${mono}`;
    ctx.fillText(dateStr, W - inset, 94);

    if (hero) {
      drawFrame(ctx, hero, inset, 126, innerW, 640, th);
    } else {
      // Older albums and shared recipes have no private photos. Illustrate
      // them with the actual fruit selections, never an unrelated kitchen.
      ctx.fillStyle = th.chipBg;
      ctx.fillRect(inset, 126, innerW, 640);
      const size = Math.min(280, Math.floor((innerW - 96) / fruitImages.length) - 20);
      fruitImages.forEach((img, i) => {
        const x = W / 2 + (i - fruitImages.length / 2) * (size + 20) + 10;
        drawFrame(ctx, img, x, 446 - size / 2, size, size, th);
      });
      ctx.textAlign = 'center';
      ctx.fillStyle = th.sub;
      ctx.font = `600 24px ${serif}`;
      ctx.fillText(zh ? '配方图鉴' : 'Recipe portrait', W / 2, 666);
    }
    drawPalette(ctx, sim.colors, inset, 776, innerW, 15);

    ctx.textAlign = 'left';
    ctx.fillStyle = th.sub;
    ctx.font = `500 22px ${sans}`;
    ctx.fillText(`${base}   /   ${texture}`, inset, 835, 548);
    ctx.textAlign = 'right';
    ctx.font = `500 19px ${mono}`;
    const count = zh ? `${steps.length} 帧手作记录` : `${steps.length} FRAME${steps.length === 1 ? '' : 'S'}`;
    ctx.fillText(steps.length ? count : zh ? '配方记录' : 'RECIPE', W - inset, 835);

    ctx.textAlign = 'left';
    ctx.fillStyle = th.ink;
    ctx.font = `700 54px ${serif}`;
    drawCaption(ctx, title, inset, 925, innerW, 62);
    ctx.fillStyle = th.sub;
    ctx.font = `500 24px ${serif}`;
    drawCaption(ctx, `“${note}”`, inset, 1031, innerW, 35);
    ctx.fillStyle = th.line;
    ctx.fillRect(inset, 1091, innerW, 2);
    ctx.fillStyle = th.sub;
    ctx.font = `500 19px ${sans}`;
    ctx.fillText(zh ? '手作出品    /    CRAFTED BY' : 'CRAFTED BY', inset, 1130);
    ctx.textAlign = 'right';
    ctx.fillStyle = th.ink;
    ctx.font = `600 24px ${serif}`;
    ctx.fillText(author, W - inset, 1130, 495);
    return;
  }

  if (pageIndex === 1 || pageIndex === 2) {
    ctx.textAlign = 'left';
    ctx.fillStyle = th.sub;
    ctx.font = `500 18px ${mono}`;
    ctx.fillText(pageIndex === 1 ? '01   /   TASTING NOTES' : '02   /   FROM CRATE TO GLASS', inset, 74);
    ctx.fillStyle = th.ink;
    ctx.font = `700 42px ${serif}`;
    ctx.fillText(section, inset, 123);
    ctx.textAlign = 'right';
    ctx.fillStyle = th.sub;
    ctx.font = `500 19px ${mono}`;
    ctx.fillText(issue, W - inset, 122);
  }

  if (pageIndex === 1) {
    const rowH = Math.floor(390 / sim.resolvedFruits.length);
    const size = Math.min(235, rowH - 18);
    sim.resolvedFruits.forEach(({ entry, family, share }, i) => {
      const cy = 164 + rowH * (i + 0.5);
      const left = inset + size + 25;
      const textW = W - inset - left - 125;
      drawFrame(ctx, fruitImages[i], inset, cy - size / 2, size, size, th);
      ctx.textAlign = 'left';
      ctx.fillStyle = th.ink;
      ctx.font = `600 27px ${serif}`;
      ctx.fillText(zh ? family.zh : family.en, left, cy - 31, textW);
      ctx.fillStyle = th.sub;
      ctx.font = `500 20px ${sans}`;
      ctx.fillText(entry.name, left, cy + 4, textW);
      ctx.font = 'italic 19px Georgia, serif';
      // The catalog appends Chinese sourcing notes to some Latin names.
      const botanicalName = family.scientific.split('；')[0]
        .replace(/（.*?）/g, '').replace(/、/g, ', ').replace(/\s*与\s*/g, ' / ').replace(/\s*\p{Script=Han}.*$/u, '');
      ctx.fillText(botanicalName, left, cy + 35, textW);

      ctx.textAlign = 'right';
      ctx.fillStyle = th.ink;
      ctx.font = `500 26px ${mono}`;
      ctx.fillText(`${Math.round(share * 100)}%`, W - inset, cy - 19);
      drawPalette(ctx, [entry.skin[0], ...entry.flesh.slice(0, 2)], W - inset - 98, cy + 14, 98, 25);
    });
    ctx.fillStyle = th.line;
    ctx.fillRect(inset, 571, innerW, 2);

    ctx.textAlign = 'left';
    ctx.fillStyle = th.sub;
    ctx.font = `600 21px ${sans}`;
    ctx.fillText(zh ? '基底与口感' : 'Base & texture', inset, 638);
    ctx.fillStyle = sim.base.color;
    ctx.beginPath();
    ctx.arc(72, 690, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = th.line;
    ctx.stroke();
    ctx.fillStyle = th.ink;
    ctx.font = `600 32px ${serif}`;
    ctx.fillText(base, 104, 690, 316);
    ctx.font = `600 29px ${serif}`;
    ctx.fillText(texture, inset, 740, 365);
    ctx.fillStyle = th.sub;
    ctx.font = `500 21px ${sans}`;
    ctx.fillText(zh ? `冰量  ${sim.config.ice}%` : `Ice  ${sim.config.ice}%`, inset, 807);
    ctx.fillText(zh ? `搅打  ${sim.config.blend}%` : `Blend  ${sim.config.blend}%`, inset + 179, 807);
    ctx.fillText(zh ? `甜度  ${sim.flavor.sweet}` : `Sweetness  ${sim.flavor.sweet}`, inset, 853);
    ctx.fillText(zh ? `果酸  ${sim.flavor.tart}` : `Tartness  ${sim.flavor.tart}`, inset + 179, 853);
    drawFlavorRadar(ctx, 637, 755, 140, sim, zh, th);

    ctx.fillStyle = th.chipBg;
    ctx.fillRect(inset, 958, innerW, 177);
    ctx.textAlign = 'left';
    ctx.fillStyle = th.sub;
    ctx.font = `600 19px ${sans}`;
    ctx.fillText(zh ? '今日手记   /   JOURNAL' : 'JOURNAL', inset + 25, 995);
    ctx.fillStyle = th.ink;
    ctx.font = `500 24px ${serif}`;
    drawCaption(ctx, `“${note}”`, inset + 25, 1067, innerW - 50, 37);
    return;
  }

  if (pageIndex === 2) {
    drawContactSheet(ctx, steps, frames, sim.colors, zh, th);
    return;
  }

  drawCornerMonogram(ctx, W / 2 - 49, 64, 1.5, th.ink);
  ctx.textAlign = 'center';
  ctx.fillStyle = th.ink;
  ctx.font = `600 42px ${serif}`;
  ctx.fillText('COOL Corner', W / 2, 180);
  ctx.fillStyle = th.sub;
  ctx.font = `500 19px ${mono}`;
  ctx.fillText(`${issue}    /    ${dateStr}`, W / 2, 230);
  drawPalette(ctx, sim.colors, 330, 268, 240, 12);

  ctx.fillStyle = th.ink;
  ctx.font = `700 40px ${serif}`;
  drawCaption(ctx, title, W / 2, 353, innerW - 42, 50);
  ctx.fillStyle = th.sub;
  ctx.font = `500 23px ${serif}`;
  drawCaption(ctx, `“${note}”`, W / 2, 448, innerW - 42, 33);
  ctx.font = `500 20px ${sans}`;
  ctx.fillText(zh ? `${author}  手作` : `Crafted by ${author}`, W / 2, 513, innerW);

  const url = buildCompactQrUrl(sim.config, opts.atlas);
  const hasQr = drawQrBlock(ctx, W / 2, 745, url);
  ctx.fillStyle = th.ink;
  ctx.font = `600 26px ${serif}`;
  ctx.fillText(
    hasQr
      ? zh ? '扫码打开街角工坊，复刻这一杯' : 'Scan to make this drink at COOL Corner'
      : zh ? '用配方链接复刻这一杯' : 'Open the recipe link to make this drink',
    W / 2, 993, innerW,
  );
  ctx.fillStyle = th.sub;
  ctx.font = `500 18px ${sans}`;
  drawCaption(ctx, hasQr ? url.split('?')[0].replace('https://', '') : url, W / 2, 1048, innerW - 40, 27);
}

/** Four 900 × 1240 pages separated by three 24px gutters. */
export async function renderFullBookletScroll(opts: BookletOptions): Promise<HTMLCanvasElement> {
  const gap = 24;
  const totalH = H * 4 + gap * 3;

  const out = document.createElement('canvas');
  out.width = W;
  out.height = totalH;
  const outCtx = out.getContext('2d')!;
  const th = BOOKLET_THEMES[opts.theme ?? 'cream'];
  outCtx.fillStyle = th.bg;
  outCtx.fillRect(0, 0, W, totalH);

  const tmp = document.createElement('canvas');
  for (const idx of [0, 1, 2, 3] as const) {
    await renderBookletPage(tmp, opts, idx);
    outCtx.drawImage(tmp, 0, idx * (H + gap));
  }
  return out;
}
