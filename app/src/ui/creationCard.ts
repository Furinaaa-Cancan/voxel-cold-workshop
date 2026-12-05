import { thumbUrl } from '../catalog/atlas.ts';
import { encodeQR } from '../engine/qr.ts';
import { BASE_LIQUIDS, encodeMixToParams } from '../simulation/engine.ts';
import type { AtlasIndex, Locale, MixConfig, SimulationResult } from '../types.ts';

export type PostcardTheme = 'cream' | 'sage' | 'rose' | 'espresso';

export interface SavedCreationRecord {
  id: string;
  no: number;
  title: string;
  author: string;
  config: MixConfig;
  colors: string[];
  garnishColor: string;
  createdAt: number;
}

const GALLERY_KEY = 'cool-corner-creations-v1';

export function loadSavedCreations(): SavedCreationRecord[] {
  try {
    const raw = window.localStorage?.getItem(GALLERY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 24) : [];
  } catch {
    return [];
  }
}

export function saveCreationRecord(record: SavedCreationRecord): SavedCreationRecord[] {
  const list = [record, ...loadSavedCreations().filter((r) => r.id !== record.id)].slice(0, 24);
  try {
    window.localStorage?.setItem(GALLERY_KEY, JSON.stringify(list));
  } catch {}
  return list;
}

const POSTCARD_THEMES: Record<
  PostcardTheme,
  { bg: string; ink: string; sub: string; muted: string; line: string; chipBg: string; radarStroke: string }
> = {
  cream: {
    bg: '#faf5ec',
    ink: '#25362c',
    sub: '#48584d',
    muted: '#7c8a7e',
    line: 'rgba(54, 79, 62, 0.16)',
    chipBg: '#f1eadc',
    radarStroke: 'rgba(54, 79, 62, 0.16)',
  },
  sage: {
    bg: '#eef4eb',
    ink: '#1f3629',
    sub: '#3f5747',
    muted: '#6c8272',
    line: 'rgba(42, 74, 54, 0.16)',
    chipBg: '#e1ebd9',
    radarStroke: 'rgba(42, 74, 54, 0.16)',
  },
  rose: {
    bg: '#fbf1ef',
    ink: '#3a282a',
    sub: '#654a4d',
    muted: '#96787b',
    line: 'rgba(110, 62, 66, 0.16)',
    chipBg: '#f4e3df',
    radarStroke: 'rgba(110, 62, 66, 0.16)',
  },
  espresso: {
    bg: '#23201e',
    ink: '#fbf4e8',
    sub: '#ded3c3',
    muted: '#a49889',
    line: 'rgba(250, 236, 214, 0.18)',
    chipBg: '#322d29',
    radarStroke: 'rgba(250, 236, 214, 0.22)',
  },
};

export interface CreationCardOptions {
  atlas: AtlasIndex;
  config: MixConfig;
  sim: SimulationResult;
  locale: Locale;
  snapshotDataUrl: string;
  customTitle: string;
  author: string;
  creationNo: number;
  theme?: PostcardTheme;
}

export function buildShareableRecipeUrl(
  config: MixConfig,
  atlas: AtlasIndex,
  locale: Locale,
): string {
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

function drawFlavorRadar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sim: SimulationResult,
  zh: boolean,
  palette: { radarStroke: string; sub: string },
): void {
  const axes: Array<[string, number]> = [
    [zh ? '甜度' : 'SWEET', sim.flavor.sweet],
    [zh ? '果酸' : 'TART', sim.flavor.tart],
    [zh ? '绵密' : 'CREAMY', sim.flavor.creamy],
    [zh ? '清爽' : 'FRESH', sim.flavor.fresh],
    [zh ? '风味' : 'EXOTIC', sim.flavor.exotic],
  ];

  // Concentric pentagon guides
  ctx.strokeStyle = palette.radarStroke;
  ctx.lineWidth = 1.5;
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

  // Axis spokes & labels
  ctx.fillStyle = palette.sub;
  ctx.font = '600 16px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  axes.forEach(([label], idx) => {
    const a = -Math.PI / 2 + (idx / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
    ctx.stroke();
    const lx = cx + Math.cos(a) * (radius + 26);
    const ly = cy + Math.sin(a) * (radius + 22);
    ctx.fillText(label, lx, ly);
  });

  // Filled flavor polygon tinted with milkshake color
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
  ctx.lineWidth = 3;
  ctx.stroke();
}

/**
 * Renders a crisp, archival 900x1240 editorial postcard onto the target canvas,
 * combining the player's live 3D café snapshot, fruit stamps, color strip,
 * 5-axis flavor radar, custom title/signature, and a real scannable QR code!
 */
export async function renderCreationPostcard(
  canvas: HTMLCanvasElement,
  opts: CreationCardOptions,
): Promise<void> {
  const W = 900;
  const H = 1240;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const zh = opts.locale === 'zh';
  const th = POSTCARD_THEMES[opts.theme ?? 'cream'];

  // 1. Curated Archival Paper Base + Hairline Museum Frame
  ctx.fillStyle = th.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = th.line;
  ctx.lineWidth = 2;
  ctx.strokeRect(26, 26, W - 52, H - 52);

  // 2. Editorial Masthead + Bespoke Voxel Arch Emblem
  const today = new Date();
  const dateStr = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;
  const noStr = `NO.${String(opts.creationNo).padStart(3, '0')}`;

  // Miniature Arch & Voxel Coupe stamp
  ctx.save();
  ctx.translate(56, 51);
  const archGrad = ctx.createLinearGradient(0, 0, 28, 32);
  archGrad.addColorStop(0, '#ffd5a6');
  archGrad.addColorStop(0.55, '#f2a29b');
  archGrad.addColorStop(1, '#5d4d5c');
  ctx.beginPath();
  ctx.moveTo(2, 16);
  ctx.arc(15, 16, 13, Math.PI, 0);
  ctx.lineTo(28, 30);
  ctx.quadraticCurveTo(28, 33, 25, 33);
  ctx.lineTo(5, 33);
  ctx.quadraticCurveTo(2, 33, 2, 30);
  ctx.closePath();
  ctx.fillStyle = archGrad;
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 248, 232, 0.92)';
  ctx.fillRect(0, 16, 30, 1.5);
  ctx.fillRect(9, 13, 12, 16);
  ctx.fillStyle = '#f29b9b';
  ctx.fillRect(10.5, 16, 9, 3.5);
  ctx.fillStyle = '#f7c894';
  ctx.fillRect(10.5, 20.5, 9, 3.5);
  ctx.fillStyle = '#89ab81';
  ctx.fillRect(10.5, 25, 9, 3);
  ctx.restore();

  ctx.fillStyle = th.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '700 24px "Fraunces", "Noto Serif SC", Georgia, serif';
  ctx.fillText('COOL Corner', 98, 68);

  ctx.fillStyle = th.muted;
  ctx.font = '500 12px "Silkscreen", ui-monospace, monospace';
  ctx.fillText('VOXEL COLD WORKSHOP', 284, 69);

  ctx.textAlign = 'right';
  ctx.fillStyle = th.muted;
  ctx.font = '400 14px "Silkscreen", ui-monospace, monospace';
  ctx.fillText(`${noStr} · ${dateStr}`, W - 56, 68);

  // 3. Live 3D COOL CORNER Snapshot Photo Frame
  const photoX = 56;
  const photoY = 104;
  const photoW = W - 112;
  const photoH = 448;

  ctx.save();
  drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 10);
  ctx.clip();
  ctx.fillStyle = '#dceef5';
  ctx.fillRect(photoX, photoY, photoW, photoH);
  const snapImg = await loadImage(opts.snapshotDataUrl);
  if (snapImg) {
    // Center-crop cover fill
    const imgRatio = snapImg.width / Math.max(1, snapImg.height);
    const boxRatio = photoW / photoH;
    let sw = snapImg.width;
    let sh = snapImg.height;
    let sx = 0;
    let sy = 0;
    if (imgRatio > boxRatio) {
      sw = snapImg.height * boxRatio;
      sx = (snapImg.width - sw) / 2;
    } else {
      sh = snapImg.width / boxRatio;
      sy = (snapImg.height - sh) / 2;
    }
    ctx.drawImage(snapImg, sx, sy, sw, sh, photoX, photoY, photoW, photoH);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(54, 79, 62, 0.14)';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 10);
  ctx.stroke();

  // 4. Signature 4-Stop Milkshake Color Palette Ribbon
  const palY = photoY + photoH + 22;
  const swatchW = photoW / 4;
  opts.sim.colors.slice(0, 4).forEach((hex, idx) => {
    ctx.fillStyle = hex;
    ctx.fillRect(photoX + idx * swatchW, palY, swatchW + 0.5, 22);
  });

  // 5. Creation Title & Poetic Tasting Note
  const titleY = palY + 62;
  const title = opts.customTitle.trim() || (zh ? opts.sim.titleZh : opts.sim.titleEn);
  ctx.textAlign = 'left';
  ctx.fillStyle = th.ink;
  ctx.font = '700 36px "Fraunces", "Noto Serif SC", "Songti SC", serif';
  ctx.fillText(title, photoX, titleY, photoW);

  const baseInfo = BASE_LIQUIDS[opts.config.base];
  const metaLine = zh
    ? `${baseInfo.zh}基底 · ${opts.sim.texture.zh} · 冰感 ${opts.config.ice}%`
    : `${baseInfo.en} Base · ${opts.sim.texture.en} · Ice ${opts.config.ice}%`;
  ctx.fillStyle = th.muted;
  ctx.font = '500 18px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.fillText(metaLine, photoX, titleY + 38);

  const note = zh ? opts.sim.tastingNoteZh : opts.sim.tastingNoteEn;
  ctx.fillStyle = th.sub;
  ctx.font = '500 18px "Noto Serif SC", "Songti SC", Georgia, serif';
  const maxChars = zh ? 36 : 68;
  const line1 = note.slice(0, maxChars);
  const line2 = note.slice(maxChars, maxChars * 2);
  ctx.fillText(line1, photoX, titleY + 76);
  if (line2) ctx.fillText(line2, photoX, titleY + 104);

  // Hairline divider
  const divY = titleY + 132;
  ctx.strokeStyle = th.line;
  ctx.beginPath();
  ctx.moveTo(photoX, divY);
  ctx.lineTo(W - photoX, divY);
  ctx.stroke();

  // 6. Left Column: Botanical Fruit Stamps | Right Column: 5-Axis Flavor Radar
  const colY = divY + 26;
  const fruits = opts.sim.resolvedFruits;
  const thumbImgs = await Promise.all(fruits.map((rf) => loadImage(thumbUrl(rf.entry.id))));

  ctx.fillStyle = th.muted;
  ctx.font = '400 13px "Silkscreen", ui-monospace, monospace';
  ctx.fillText('BOTANICAL RECIPE', photoX, colY + 10);

  fruits.forEach((rf, idx) => {
    const ry = colY + 38 + idx * 82;
    const img = thumbImgs[idx];
    ctx.fillStyle = th.chipBg;
    drawRoundedRect(ctx, photoX, ry, 68, 68, 8);
    ctx.fill();
    if (img) {
      ctx.save();
      drawRoundedRect(ctx, photoX, ry, 68, 68, 8);
      ctx.clip();
      ctx.drawImage(img, photoX, ry, 68, 68);
      ctx.restore();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = th.ink;
    ctx.font = '600 21px "Noto Serif SC", Georgia, serif';
    const label = zh ? `${rf.family.zh} · ${rf.entry.name}` : rf.entry.name;
    ctx.fillText(label, photoX + 84, ry + 24, 340);

    ctx.fillStyle = th.muted;
    ctx.font = 'italic 15px Georgia, serif';
    ctx.fillText(`${rf.family.scientific}  ×${rf.parts}`, photoX + 84, ry + 50, 340);
  });

  // 5-Axis Flavor Radar on Right
  drawFlavorRadar(ctx, W - 210, colY + 148, 96, opts.sim, zh, th);

  // 7. Bottom Signature & Scannable QR Footer!
  const footY = H - 178;
  ctx.strokeStyle = th.line;
  ctx.beginPath();
  ctx.moveTo(photoX, footY - 18);
  ctx.lineTo(W - photoX, footY - 18);
  ctx.stroke();

  const authorText = opts.author.trim()
    ? `Crafted by ${opts.author.trim()}`
    : zh
      ? 'Crafted at COOL CORNER · 街角调饮师'
      : 'Crafted at COOL CORNER';
  ctx.textAlign = 'left';
  ctx.fillStyle = th.ink;
  ctx.font = '600 22px "Fraunces", "Noto Serif SC", Georgia, serif';
  ctx.fillText(authorText, photoX, footY + 32);

  ctx.fillStyle = th.muted;
  ctx.font = '500 16px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.fillText(
    zh ? '扫码或打开链接，在 3D 街角冷饮店复刻这杯特调' : 'Scan QR to open & craft this exact drink in 3D',
    photoX,
    footY + 68,
  );
  ctx.font = '400 12px "Silkscreen", ui-monospace, monospace';
  ctx.fillStyle = th.muted;
  ctx.fillText('furinaaa-cancan.github.io/voxel-cold-workshop', photoX, footY + 100);

  // Real scannable QR code on bottom-right!
  try {
    const qrUrl = buildCompactQrUrl(opts.config, opts.atlas);
    const matrix = encodeQR(qrUrl);
    const n = matrix.length;
    const qrSize = 122;
    const pad = 8;
    const qx = W - photoX - qrSize;
    const qy = footY - 4;

    ctx.fillStyle = '#ffffff';
    drawRoundedRect(ctx, qx - pad, qy - pad, qrSize + pad * 2, qrSize + pad * 2, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(54, 79, 62, 0.14)';
    ctx.stroke();

    const cell = qrSize / n;
    ctx.fillStyle = '#26362c';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r]![c]) {
          ctx.fillRect(qx + c * cell, qy + r * cell, Math.ceil(cell), Math.ceil(cell));
        }
      }
    }
  } catch {
    // Graceful fallback if payload ever exceeds cap
  }
}
