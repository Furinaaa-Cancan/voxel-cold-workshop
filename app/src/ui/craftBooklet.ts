import { thumbUrl } from '../catalog/atlas.ts';
import { encodeQR } from '../engine/qr.ts';
import { BASE_LIQUIDS, encodeMixToParams } from '../simulation/engine.ts';
import type { AtlasIndex, Locale, MixConfig, SimulationResult } from '../types.ts';

export type BookletTheme = 'cream' | 'sage' | 'rose' | 'espresso';
export type CraftStepKind = 'harvest' | 'rinse' | 'slice' | 'blend' | 'pour';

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
  theme?: BookletTheme;
}

const GALLERY_KEY = 'cool-corner-creations-v1';

export function loadSavedBooklets(): SavedBookletRecord[] {
  try {
    const raw = window.localStorage?.getItem(GALLERY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 24).map((r) => ({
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
    }));
  } catch {
    return [];
  }
}

export function saveBookletRecord(record: SavedBookletRecord): SavedBookletRecord[] {
  const list = [record, ...loadSavedBooklets().filter((r) => r.id !== record.id)].slice(0, 24);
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

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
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
  W: number,
  H: number,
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
  ctx.font = '500 12px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(sectionLabel, 58, H - 52);

  ctx.textAlign = 'right';
  ctx.font = '400 12px "Silkscreen", ui-monospace, monospace';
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
  ctx.font = '600 15px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  axes.forEach(([label], idx) => {
    const a = -Math.PI / 2 + (idx / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
    ctx.stroke();
    ctx.fillText(label, cx + Math.cos(a) * (radius + 26), cy + Math.sin(a) * (radius + 22));
  });

  ctx.beginPath();
  axes.forEach(([, val], idx) => {
    const a = -Math.PI / 2 + (idx / 5) * Math.PI * 2;
    const k = Math.max(0.18, val / 100);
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

function drawQrBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  url: string,
): void {
  const matrix = encodeQR(url);
  const n = matrix.length;
  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, x - 12, y - 12, size + 24, size + 24, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(42, 60, 48, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const cell = size / n;
  ctx.fillStyle = '#1f2e25';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r]![c]) {
        ctx.fillRect(x + c * cell, y + r * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  }
}

function formatToday(): string {
  const d = new Date();
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Renders one of 4 interactive Craft Process Zine spreads (900x1240):
 *  0 = Cover (Hero sunset shot, title, color ribbon, signature)
 *  1 = Botanicals & Tasting Notes (Fruit specimens, flavor radar, barista journal note)
 *  2 = Making-Of Process Contact Sheet (Candid 3D step photos from crate to glass!)
 *  3 = Back Colophon & Scannable 3D Replay QR
 */
export async function renderBookletPage(
  canvas: HTMLCanvasElement,
  opts: BookletOptions,
  pageIndex: 0 | 1 | 2 | 3,
): Promise<void> {
  const W = 900;
  const H = 1240;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const zh = opts.locale === 'zh';
  const th = BOOKLET_THEMES[opts.theme ?? 'cream'];
  const issueStr = `ISSUE NO.${String(opts.issueNo).padStart(3, '0')}`;
  const dateStr = formatToday();
  const title = opts.customTitle.trim() || (zh ? opts.sim.titleZh : opts.sim.titleEn);
  const author = opts.author.trim() || (zh ? '街角调饮师' : 'Corner Barista');
  const note =
    opts.note.trim() ||
    (zh ? '傍晚五点四十五，在街角慢慢调完这一杯。' : '17:45 at the corner shop — crafted unhurriedly in golden light.');

  if (pageIndex === 0) {
    // ==================== PAGE 1: COVER ====================
    drawPageShell(ctx, W, H, th, '01 / 04', zh ? 'COOL Corner · 手作特调小册子' : 'COOL Corner · CRAFT PROCESS ZINE');

    // Masthead
    drawCornerMonogram(ctx, 56, 54, 0.54, th.ink);
    ctx.fillStyle = th.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '600 26px "Fraunces", "Noto Serif SC", Georgia, serif';
    ctx.fillText('COOL Corner', 98, 71);

    ctx.textAlign = 'right';
    ctx.fillStyle = th.muted;
    ctx.font = '400 13px "Silkscreen", ui-monospace, monospace';
    ctx.fillText(`${issueStr} · ${dateStr}`, W - 58, 71);

    // Subtle masthead hairline
    ctx.strokeStyle = th.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(58, 104);
    ctx.lineTo(W - 58, 104);
    ctx.stroke();

    // Hero 3D Sunset Frame
    const px = 58;
    const py = 126;
    const pw = W - 116;
    const ph = 536;
    ctx.save();
    drawRoundedRect(ctx, px, py, pw, ph, 10);
    ctx.clip();
    ctx.fillStyle = th.photoBg;
    ctx.fillRect(px, py, pw, ph);
    const heroImg = await loadImage(opts.heroSnapshot);
    if (heroImg) drawCoverImage(ctx, heroImg, px, py, pw, ph);
    ctx.restore();
    ctx.strokeStyle = th.line;
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, px, py, pw, ph, 10);
    ctx.stroke();

    // 4-Color Tasting Palette Strip directly beneath the photo
    const swY = py + ph + 24;
    const swW = pw / opts.sim.colors.length;
    opts.sim.colors.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(px + i * swW, swY, swW - (i < opts.sim.colors.length - 1 ? 4 : 0), 14);
    });

    // Editorial Cover Title & Subtitle
    ctx.textAlign = 'left';
    ctx.fillStyle = th.muted;
    ctx.font = '500 13px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
    ctx.fillText(
      zh
        ? `第 ${opts.issueNo} 辑  ·  ${opts.steps.length} 帧手作记录  ·  456 水果植物志`
        : `EDITION ${opts.issueNo}  ·  ${opts.steps.length} PROCESS FRAMES  ·  456 FRUIT ATLAS`,
      px,
      swY + 46,
    );

    ctx.fillStyle = th.ink;
    ctx.font = '700 50px "Fraunces", "Noto Serif SC", Georgia, serif';
    ctx.fillText(title, px, swY + 104, pw);

    // Mood quote preview
    ctx.fillStyle = th.sub;
    ctx.font = 'italic 20px "Fraunces", "Noto Serif SC", Georgia, serif';
    ctx.fillText(`“${note}”`, px, swY + 168, pw);

    // Subtle divider & author colophon
    ctx.strokeStyle = th.line;
    ctx.beginPath();
    ctx.moveTo(px, H - 156);
    ctx.lineTo(W - 58, H - 156);
    ctx.stroke();

    ctx.fillStyle = th.muted;
    ctx.font = '500 13px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
    ctx.fillText(zh ? '手作出品 / CRAFTED BY' : 'CRAFTED BY', px, H - 122);
    ctx.fillStyle = th.ink;
    ctx.font = '600 22px "Fraunces", "Noto Serif SC", Georgia, serif';
    ctx.fillText(author, px, H - 92);

    ctx.textAlign = 'right';
    ctx.fillStyle = th.muted;
    ctx.font = '400 12px "Silkscreen", ui-monospace, monospace';
    ctx.fillText(`${zh ? opts.sim.texture.zh : opts.sim.texture.en.toUpperCase()} · ${zh ? BASE_LIQUIDS[opts.config.base].zh : BASE_LIQUIDS[opts.config.base].en.toUpperCase()}`, W - 58, H - 92);
    return;
  }

  if (pageIndex === 1) {
    // ==================== PAGE 2: BOTANICALS & TASTING NOTES ====================
    drawPageShell(ctx, W, H, th, '02 / 04', zh ? '01 · 原料植物志与风味档案' : '01 · BOTANICALS & TASTING PROFILE');

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = th.muted;
    ctx.font = '400 13px "Silkscreen", ui-monospace, monospace';
    ctx.fillText('CHAPTER 01 · SPECIMENS & PALATE', 58, 74);

    ctx.fillStyle = th.ink;
    ctx.font = '700 34px "Fraunces", "Noto Serif SC", Georgia, serif';
    ctx.fillText(zh ? '原料植物志' : 'Botanical Ingredients', 58, 118);

    // Fruit specimen cards (up to 3 distinct fruits)
    const fruitMap = new Map(opts.atlas.fruits.map((f) => [f.id, f]));
    const famMap = new Map(opts.atlas.groups.map((g) => [g.id, g]));
    const thumbs = await Promise.all(opts.config.fruits.map((sel) => loadImage(thumbUrl(sel.id))));

    let curY = 166;
    opts.config.fruits.slice(0, 3).forEach((sel, idx) => {
      const f = fruitMap.get(sel.id);
      const fam = f ? famMap.get(f.family) : null;
      const cardH = 112;
      ctx.fillStyle = th.chipBg;
      drawRoundedRect(ctx, 58, curY, W - 116, cardH, 10);
      ctx.fill();

      const img = thumbs[idx];
      if (img) {
        ctx.save();
        drawRoundedRect(ctx, 74, curY + 14, 84, 84, 8);
        ctx.clip();
        drawCoverImage(ctx, img, 74, curY + 14, 84, 84);
        ctx.restore();
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = th.ink;
      ctx.font = '600 22px "Fraunces", "Noto Serif SC", Georgia, serif';
      const displayName = f ? `${zh ? fam?.zh ?? f.family : fam?.en ?? f.family} · ${f.name}` : sel.id;
      ctx.fillText(displayName, 178, curY + 38, 520);

      ctx.fillStyle = th.muted;
      ctx.font = 'italic 15px Georgia, serif';
      ctx.fillText(fam?.scientific ?? 'Botanical Cultivar', 178, curY + 66, 480);

      if (f?.note) {
        ctx.fillStyle = th.sub;
        ctx.font = '400 14px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
        ctx.fillText(f.note, 178, curY + 90, 560);
      }

      // Ratio tag on right
      ctx.textAlign = 'right';
      ctx.fillStyle = th.ink;
      ctx.font = '600 15px "Silkscreen", ui-monospace, monospace';
      ctx.fillText(`${Math.round(100 * sel.parts / opts.config.fruits.reduce((n,f)=>n+f.parts,0))}%`, W - 78, curY + 42);

      // Swatches
      const swColors = [...(f?.skin.slice(0, 1) ?? []), ...(f?.flesh.slice(0, 2) ?? [])];
      swColors.forEach((sc, si) => {
        ctx.fillStyle = sc;
        ctx.beginPath();
        ctx.arc(W - 84 - si * 22, curY + 80, 7, 0, Math.PI * 2);
        ctx.fill();
      });

      curY += cardH + 16;
    });

    // Lower split: Left = Base + Texture + Barista Note; Right = 5-Axis Flavor Radar
    const splitY = Math.max(curY + 26, 560);
    ctx.strokeStyle = th.line;
    ctx.beginPath();
    ctx.moveTo(58, splitY - 16);
    ctx.lineTo(W - 58, splitY - 16);
    ctx.stroke();

    const baseInfo = BASE_LIQUIDS[opts.config.base];
    const texText = zh ? opts.sim.texture.zh : opts.sim.texture.en;

    ctx.textAlign = 'left';
    ctx.fillStyle = th.muted;
    ctx.font = '400 12px "Silkscreen", ui-monospace, monospace';
    ctx.fillText(zh ? '基底与质地 / FORMULA' : 'BASE & TEXTURE', 58, splitY + 18);

    ctx.fillStyle = baseInfo.color;
    ctx.beginPath();
    ctx.arc(72, splitY + 62, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = th.line;
    ctx.stroke();

    ctx.fillStyle = th.ink;
    ctx.font = '600 22px "Fraunces", "Noto Serif SC", Georgia, serif';
    ctx.fillText(zh ? `${baseInfo.zh}基底 · ${texText}` : `${baseInfo.en} · ${texText}`, 98, splitY + 62);

    ctx.fillStyle = th.sub;
    ctx.font = '400 15px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
    ctx.fillText(
      zh
        ? `冰量 ${opts.config.ice}%  ·  搅打细度 ${opts.config.blend}%  ·  甜度 ${opts.sim.flavor.sweet}`
        : `Ice ${opts.config.ice}%  ·  Blend ${opts.config.blend}%  ·  Sweetness ${opts.sim.flavor.sweet}`,
      58,
      splitY + 104,
    );

    // Barista handwritten-style note box
    ctx.fillStyle = th.chipBg;
    drawRoundedRect(ctx, 58, splitY + 148, 380, 178, 10);
    ctx.fill();
    ctx.fillStyle = th.muted;
    ctx.font = '400 12px "Silkscreen", ui-monospace, monospace';
    ctx.fillText(zh ? '今日手记 · BARISTA NOTE' : 'BARISTA JOURNAL NOTE', 78, splitY + 178);

    ctx.fillStyle = th.ink;
    ctx.font = 'italic 19px "Fraunces", "Noto Serif SC", Georgia, serif';
    wrapCanvasText(ctx, `“${note}”`, 78, splitY + 216, 340, 30, 3);

    // 5-Axis Flavor Radar on right
    drawFlavorRadar(ctx, 648, splitY + 165, 134, opts.sim, zh, th);
    return;
  }

  if (pageIndex === 2) {
    // ==================== PAGE 3: MAKING-OF PROCESS CONTACT SHEET ====================
    drawPageShell(ctx, W, H, th, '03 / 04', zh ? '02 · 制作过程实拍手账' : '02 · MAKING-OF CONTACT SHEET');

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = th.muted;
    ctx.font = '400 13px "Silkscreen", ui-monospace, monospace';
    ctx.fillText('CHAPTER 02 · FROM CRATE TO GLASS', 58, 74);

    ctx.fillStyle = th.ink;
    ctx.font = '700 34px "Fraunces", "Noto Serif SC", Georgia, serif';
    ctx.fillText(zh ? '制作过程手账' : 'Making-Of Contact Sheet', 58, 118);

    const steps = opts.steps.slice(0, 6);
    const stepImgs = await Promise.all(steps.map((s) => loadImage(s.snapshotUrl)));

    if (steps.length === 0) {
      // Gentle artistic empty state before crafting begins
      ctx.fillStyle = th.chipBg;
      drawRoundedRect(ctx, 58, 180, W - 116, 780, 12);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = th.ink;
      ctx.font = '600 26px "Fraunces", "Noto Serif SC", Georgia, serif';
      ctx.fillText(
        zh ? '去吧台挑选一颗水果，小册子会自动记录每一步' : 'Pick a fruit at the bar — every step is captured here',
        W / 2,
        540,
      );
      ctx.fillStyle = th.muted;
      ctx.font = '400 16px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
      ctx.fillText(
        zh ? '选果 · 净洗 · 切块 · 搅打 · 装杯  都会留成真实 3D 底片' : 'Harvest · Rinse · Slice · Blend · Pour — saved automatically as 3D stills',
        W / 2,
        586,
      );
      return;
    }

    // 2-column 35mm film contact sheet layout!
    const cols = 2;
    const gapX = 28;
    const gapY = 30;
    const cardW = (W - 116 - gapX) / cols;
    const rows = Math.min(3, Math.ceil(steps.length / cols));
    const cardH = rows <= 2 ? 420 : 292;
    const photoH = rows <= 2 ? 316 : 206;

    steps.forEach((st, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = 58 + col * (cardW + gapX);
      const y = 166 + row * (cardH + gapY);

      // Tactile archival mat card
      ctx.fillStyle = th.chipBg;
      drawRoundedRect(ctx, x, y, cardW, cardH, 8);
      ctx.fill();
      ctx.strokeStyle = th.line;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Candid 3D snapshot frame
      const fx = x + 14;
      const fy = y + 14;
      const fw = cardW - 28;
      ctx.save();
      drawRoundedRect(ctx, fx, fy, fw, photoH, 5);
      ctx.clip();
      ctx.fillStyle = th.photoBg;
      ctx.fillRect(fx, fy, fw, photoH);
      const img = stepImgs[idx];
      if (img) drawCoverImage(ctx, img, fx, fy, fw, photoH);
      ctx.restore();

      // Step frame number + timestamp
      ctx.textAlign = 'left';
      ctx.fillStyle = th.muted;
      ctx.font = '400 11px "Silkscreen", ui-monospace, monospace';
      ctx.fillText(`STEP 0${idx + 1}`, fx, fy + photoH + 24);

      ctx.textAlign = 'right';
      ctx.fillText(st.timeStr, fx + fw, fy + photoH + 24);

      // Step caption
      ctx.textAlign = 'left';
      ctx.fillStyle = th.ink;
      ctx.font = '600 19px "Fraunces", "Noto Serif SC", Georgia, serif';
      ctx.fillText(zh ? st.labelZh : st.labelEn, fx, fy + photoH + 52, fw);

      ctx.fillStyle = th.sub;
      ctx.font = '400 13.5px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
      ctx.fillText(zh ? st.detailZh : st.detailEn, fx, fy + photoH + 76, fw);
    });
    return;
  }

  // ==================== PAGE 4: BACK COVER & QR COLOPHON ====================
  drawPageShell(ctx, W, H, th, '04 / 04', zh ? '03 · 封底与 3D 复刻印章' : '03 · COLOPHON & 3D REPLAY STAMP');

  // Centered minimal monogram + title echo
  drawCornerMonogram(ctx, W / 2 - 24, 130, 0.78, th.ink);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = th.ink;
  ctx.font = '600 32px "Fraunces", "Noto Serif SC", Georgia, serif';
  ctx.fillText('COOL Corner', W / 2, 212);

  ctx.fillStyle = th.muted;
  ctx.font = '400 12px "Silkscreen", ui-monospace, monospace';
  ctx.fillText('VOXEL COLD WORKSHOP · ARCHIVAL EDITION', W / 2, 244);

  // Decorative 4-color palette ribbon centered
  const ribW = 240;
  const segW = ribW / opts.sim.colors.length;
  opts.sim.colors.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(W / 2 - ribW / 2 + i * segW, 286, segW - 2, 10);
  });

  // Edition summary block
  ctx.fillStyle = th.ink;
  ctx.font = '700 34px "Fraunces", "Noto Serif SC", Georgia, serif';
  ctx.fillText(title, W / 2, 368, W - 180);

  ctx.fillStyle = th.sub;
  ctx.font = 'italic 20px "Fraunces", "Noto Serif SC", Georgia, serif';
  ctx.fillText(`“${note}”`, W / 2, 422, W - 200);

  ctx.fillStyle = th.muted;
  ctx.font = '500 14px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.fillText(`${issueStr}  ·  ${dateStr}  ·  ${author}`, W / 2, 470);

  // Real scannable QR code centered cleanly
  const qrSize = 236;
  const qrX = (W - qrSize) / 2;
  const qrY = 556;
  drawQrBlock(ctx, qrX, qrY, qrSize, buildCompactQrUrl(opts.config, opts.atlas));

  ctx.textAlign = 'center';
  ctx.fillStyle = th.ink;
  ctx.font = '600 18px "Fraunces", "Noto Serif SC", Georgia, serif';
  ctx.fillText(
    zh ? '扫码打开 3D 街角工坊 · 复刻这本小册子的特调' : 'Scan to open COOL Corner in 3D & replay this recipe',
    W / 2,
    qrY + qrSize + 52,
  );
  ctx.fillStyle = th.muted;
  ctx.font = '400 13px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.fillText('furinaaa-cancan.github.io/voxel-cold-workshop', W / 2, qrY + qrSize + 84);

  // Archival colophon note at bottom
  ctx.strokeStyle = th.line;
  ctx.beginPath();
  ctx.moveTo(220, H - 188);
  ctx.lineTo(W - 220, H - 188);
  ctx.stroke();

  ctx.fillStyle = th.muted;
  ctx.font = '400 13px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.fillText(
    zh
      ? '由 COOL Corner 治愈调饮工坊自动装订 · 456 款体素水果图鉴'
      : 'Bound automatically by COOL Corner · Powered by 456 Voxel Fruits',
    W / 2,
    H - 144,
  );
}

/**
 * Stitches all 4 spreads vertically into one crisp 900x4960 (or compact 900x3640)
 * museum-grade long-scroll Zine PNG ready for WeChat / Xiaohongshu / X sharing!
 */
export async function renderFullBookletScroll(opts: BookletOptions): Promise<HTMLCanvasElement> {
  const pageW = 900;
  const pageH = 1240;
  const gap = 24;
  const totalH = pageH * 4 + gap * 3;

  const out = document.createElement('canvas');
  out.width = pageW;
  out.height = totalH;
  const outCtx = out.getContext('2d')!;
  const th = BOOKLET_THEMES[opts.theme ?? 'cream'];
  outCtx.fillStyle = th.bg;
  outCtx.fillRect(0, 0, pageW, totalH);

  const tmp = document.createElement('canvas');
  for (const idx of [0, 1, 2, 3] as const) {
    await renderBookletPage(tmp, opts, idx);
    outCtx.drawImage(tmp, 0, idx * (pageH + gap));
  }
  return out;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  lineH: number,
  maxLines: number,
): void {
  const chars = [...text];
  let line = '';
  let lineCount = 0;
  for (let i = 0; i < chars.length; i++) {
    const test = line + chars[i];
    if (ctx.measureText(test).width > maxW && line.length > 0) {
      ctx.fillText(line, x, y + lineCount * lineH);
      line = chars[i]!;
      lineCount++;
      if (lineCount >= maxLines - 1) break;
    } else {
      line = test;
    }
  }
  if (line && lineCount < maxLines) {
    ctx.fillText(line, x, y + lineCount * lineH, maxW);
  }
}
