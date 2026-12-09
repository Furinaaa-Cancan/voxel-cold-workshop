import { mixHex } from '../simulation/engine.js';

import { barPortrait } from './pixelBar.js';

export interface DrinkLook {
  color: string;
  topping: 'pearls' | 'matcha' | 'berry' | 'mango' | 'house';
}

export type Glassware = 'collins' | 'rocks' | 'coupe';

export interface PrintOptions extends DrinkLook {
  vessel: Glassware;
  glassLabel: string;
  paper: string;
  title: string;
  note: string;
  signature: string;
  date: string;
}

const serif = '"Baskerville", "Songti SC", "Noto Serif CJK SC", Georgia, serif';
const mono = '"SFMono-Regular", Consolas, monospace';
const ink = '#423641';

// The shop sign is lettering on the same square grid as the illustration.
const letters: Record<string, string[]> = {
  C: ['01111','11000','10000','10000','10000','11000','01111'],
  O: ['01110','11011','10001','10001','10001','11011','01110'],
  L: ['11000','11000','11000','11000','11000','11000','11111'],
  R: ['11110','11001','11001','11110','11100','11010','11001'],
  N: ['11001','11001','11101','11101','11011','11011','11001'],
  E: ['11111','11000','11000','11110','11000','11000','11111'],
};
function shopSign(ctx: CanvasRenderingContext2D): void {
  let x = 25;
  for (const char of 'COOL CORNER') {
    if (char === ' ') { x+=7; continue; }
    letters[char].forEach((row,y) => {
      for (let i=0; i<row.length; i++) if (row[i]==='1') ctx.fillRect(x+i*3,24+y*3,3,3);
    });
    x+=18;
  }
}

function fitted(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, width: number, family: string): void {
  ctx.font = `${size}px ${family}`;
  const measured = ctx.measureText(text).width;
  if (measured > width) ctx.font = `${Math.max(11, size * width / measured)}px ${family}`;
  ctx.fillText(text, x, y, width);
}

function rule(ctx: CanvasRenderingContext2D, y: number): void {
  ctx.fillStyle = '#b6a99a';
  ctx.fillRect(25, y, 550, .55);
}

function drawEdition(ctx: CanvasRenderingContext2D, opts: PrintOptions, image: HTMLCanvasElement): void {
  ctx.fillStyle = mixHex(opts.paper, '#fffcf3', .93);
  ctx.fillRect(0, 0, 600, 600);
  ctx.fillStyle = ink;
  shopSign(ctx);
  ctx.textAlign = 'right';
  ctx.font = '12px ' + mono;
  ctx.fillText(opts.date.split('.').join(' / '), 575, 43);
  ctx.textAlign = 'left';
  rule(ctx, 63);

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, 25, 77, 550, 370);
  ctx.imageSmoothingEnabled = true;

  ctx.fillStyle = ink;
  fitted(ctx, opts.title, 25, 491, 34, 550, serif);
  ctx.fillStyle = '#554b41';
  ctx.font = '16px ' + serif;
  const letters = Array.from(opts.note);
  let cut = letters.length;
  while (cut && ctx.measureText(letters.slice(0, cut).join('')).width > 546) cut--;
  ctx.fillText(letters.slice(0, cut).join(''), 26, 519);
  if (cut < letters.length) fitted(ctx, letters.slice(cut).join('').trim(), 26, 540, 16, 546, serif);

  rule(ctx, 552);
  ctx.fillStyle = opts.color;
  ctx.fillRect(26, 569, 12, 12);
  ctx.fillStyle = opts.paper;
  ctx.fillRect(40, 569, 12, 12);
  ctx.fillStyle = '#55493f';
  const vessel = opts.vessel.toUpperCase();
  const caption = opts.glassLabel.toUpperCase() === vessel ? vessel : vessel + '  /  ' + opts.glassLabel;
  fitted(ctx, caption, 62, 580, 13, 215, mono);
  ctx.textAlign = 'right';
  fitted(ctx, opts.signature, 574, 580, 16, 255, serif);
  ctx.textAlign = 'left';
}

export function drawDrinkPrint(canvas: HTMLCanvasElement, opts: PrintOptions): void {
  const ctx = canvas.getContext('2d')!;
  ctx.save();
  ctx.scale(canvas.width / 600, canvas.height / 600);
  drawEdition(ctx, opts, barPortrait(opts, opts.vessel, opts.paper));
  ctx.restore();
}
