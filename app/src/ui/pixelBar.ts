import { mixHex } from '../simulation/engine.js';
import type { DrinkLook, Glassware } from './drinkPrint.js';

type Point = [number, number];
type Ring = Point[];
const WIDTH = 220;
const HEIGHT = 148;

// Fill whole rows on the sprite grid. Neither the diagonals nor the glass rims
// acquire the partially transparent edge pixels of a full-resolution canvas path.
class PixelSurface {
  readonly canvas = document.createElement('canvas');
  readonly ctx: CanvasRenderingContext2D;
  constructor() {
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.ctx = this.canvas.getContext('2d')!;
  }
  rect(x: number, y: number, w: number, h: number, color: string): void {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  line(a: Point, b: Point, color: string): void {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
    for (let i = 0; i <= steps; i++) this.rect(a[0] + dx*i/steps, a[1] + dy*i/steps, 1, 1, color);
  }
  polygon(points: Point[], color: string): void {
    const ys = points.map(p => p[1]);
    this.ctx.fillStyle = color;
    for (let y = Math.max(0,Math.floor(Math.min(...ys))); y < Math.min(HEIGHT,Math.ceil(Math.max(...ys))); y++) {
      const row = y + .5;
      const xs: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i+1) % points.length];
        if ((row >= a[1]) === (row >= b[1])) continue;
        xs.push(a[0] + (row-a[1])*(b[0]-a[0])/(b[1]-a[1]));
      }
      xs.sort((a,b) => a-b);
      for (let i = 0; i+1 < xs.length; i+=2) {
        const l = Math.ceil(xs[i]-.5), r = Math.ceil(xs[i+1]-.5);
        this.ctx.fillRect(l,y,r-l,1);
      }
    }
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, color: string): void {
    for (let dy = -ry; dy <= ry; dy++) {
      const w = Math.round(rx*Math.sqrt(1-(dy/ry)**2));
      this.rect(cx-w,cy+dy,2*w+1,1,color);
    }
  }
}

function streetside(s: PixelSurface, paper: string): void {
  const sky = [mixHex(paper,'#afa3bd',.64), mixHex(paper,'#dec0c3',.63),
    mixHex(paper,'#fbc9ab',.76),mixHex(paper,'#f6d59f',.83)];
  [0,17,33,48].forEach((y,i) => s.rect(0,y,WIDTH,27,sky[i]));
  s.ellipse(46,42,10,10,'#ffe3a4');
  s.rect(18,41,25,1,sky[2]);
  const cloud = '#f2d6c6';
  for (const [x,y,w] of [[11,14,18],[18,12,16],[33,14,11],[63,25,16],[70,23,11],[83,24,9],[110,11,22]]) s.rect(x,y,w,2,cloud);
  // Three planes of rooftops, with tiled eaves, rooftop tanks and lit windows.
  for (let i=0;i<20;i++) {
    const x=i*13-5, y=48+(i*7 % 17);
    s.rect(x,y,12,36,'#b59ba5');
    if (i%3===0) s.rect(x+3,y-4,6,4,'#b59ba5');
  }
  const blocks = [[-8,56,27],[20,64,18],[40,55,30],[73,59,20],[95,49,26],[124,60,26],[153,55,27],[183,46,25],[208,62,20]];
  for (const [i,[x,y,w]] of blocks.entries()) {
    const wall = i%2 ? '#99848b' : '#a58c8a';
    s.rect(x,y,w,36,wall);
    s.rect(x+w-5,y,5,33,'#8c7c85');
    s.rect(x-1,y-1,w+2,2,'#796f7d');
    if (i%3===0) {
      s.rect(x+5,y-6,10,5,'#99848b');
      s.rect(x+4,y-7,12,1,'#77717b');
    }
    for (let wy=y+5;wy<85;wy+=8) {
      for (let wx=x+3;wx<x+w-5;wx+=7) {
        s.rect(wx,wy,3,4,(wx+wy)%4 ? '#897d86' : '#e4bd92');
        s.rect(wx,wy+4,4,1,wall);
      }
    }
  }
  // Window frame and a suspended utility wire locate the bar above the street.
  s.rect(17,43,2,36,'#7c6d74');
  s.rect(12,46,12,1,'#7c6d74');
  s.line([0,45],[18,48],'#93818a');
  s.line([18,48],[48,53],'#93818a');
  s.line([48,53],[84,55],'#93818a');
  s.line([84,55],[112,53],'#93818a');
  s.rect(0,76,220,3,'#5b535a');
  s.rect(0,79,220,3,'#b9957d');
  s.rect(0,82,220,4,'#766066');
  s.rect(0,85,220,63,mixHex(paper,'#ac7866',.67));
  s.polygon([[0,87],[93,87],[26,148],[0,148]],mixHex(paper,'#e4b78c',.78));
  s.polygon([[100,87],[117,87],[52,148],[35,148]],mixHex(paper,'#d8a783',.71));
  const grain = mixHex(paper,'#955e55',.67);
  for (const [x,y,w] of [[0,93,32],[40,99,14],[7,112,22],[37,115,8],[176,96,35],[65,137,27],[172,142,36],[192,118,12],[0,134,18]]) {
    s.rect(x,y,w,1,grain);
  }
  // The foreground mullion picks up a thin warm reflection along its edge.
  s.rect(3,0,4,77,'#665861');
  s.rect(7,0,1,76,'#b79989');
  s.rect(100,0,4,76,'#71626a');
  s.rect(104,0,1,76,'#b99c89');
}

function ring(x: number, y: number, w: number, d: number): Ring {
  return [[x-w*.61,y-d],[x+w*.61,y-d],[x+w,y-d*.42],[x+w,y+d*.46],
    [x+w*.61,y+d],[x-w*.61,y+d],[x-w,y+d*.46],[x-w,y-d*.42]];
}

function facets(s: PixelSurface, top: Ring, bottom: Ring, tones: string[]): void {
  for (let i=2;i<=6;i++) {
    s.polygon([top[i],top[(i+1)%8],bottom[(i+1)%8],bottom[i]],tones[i-2]);
  }
}

function outline(s: PixelSurface, path: Point[], color: string): void {
  path.slice(1).forEach((p,i) => s.line(path[i],p,color));
}

function ice(s: PixelSurface,x: number,y: number,w: number,accent: string): void {
  const top: Point[] = [[x,y],[x+w*.55,y-w*.23],[x+w,y],[x+w*.48,y+w*.24]];
  s.polygon([[x,y],[x+w*.48,y+w*.24],[x+w*.48,y+w*.72],[x,y+w*.45]],mixHex(accent,'#dee8db',.70));
  s.polygon([[x+w*.48,y+w*.24],[x+w,y],[x+w,y+w*.45],[x+w*.48,y+w*.72]],mixHex(accent,'#88a4a1',.65));
  s.polygon(top,'#f4ecd4');
  s.line(top[0],top[1],'#fff7dd');
}

function strawberry(s: PixelSurface,x: number,y: number): void {
  s.polygon([[x-8,y-3],[x-6,y-7],[x+4,y-7],[x+8,y-3],[x+7,y+2],[x+1,y+10],[x-2,y+10],[x-8,y+2]],'#80434e');
  s.polygon([[x-7,y-3],[x-5,y-6],[x+3,y-6],[x+5,y-2],[x+3,y+4],[x-1,y+8],[x-5,y+4]],'#cd6260');
  s.rect(x-5,y-3,3,2,'#f2977f');
  for (const [dx,dy] of [[-3,1],[1,-2],[3,2],[0,5]]) s.rect(x+dx,y+dy,1,2,'#f7c587');
  s.polygon([[x-7,y-6],[x-4,y-8],[x-1,y-7],[x+1,y-11],[x+2,y-8],[x+7,y-9],[x+4,y-5],[x+1,y-4]],'#536849');
}

function garnish(s: PixelSurface, look: DrinkLook, vessel: Glassware, x: number, y: number): void {
  if (look.topping==='berry') return strawberry(s,x,y-3);
  if (look.topping==='mango') {
    for (const [dx,dy] of [[-5,0],[1,-3],[-2,-7]]) {
      s.rect(x+dx,y+dy,7,6,'#d38c47');
      s.rect(x+dx,y+dy,5,4,'#eda34f');
      s.rect(x+dx,y+dy,4,1,'#f9c675');
    }
    return;
  }
  if (look.topping==='matcha' || look.topping==='house') {
    s.polygon([[x,y],[x-8,y-1],[x-13,y-6],[x-5,y-7],[x-1,y-4]],'#5b7750');
    s.polygon([[x-2,y-3],[x-2,y-10],[x+3,y-14],[x+4,y-8],[x+1,y-3]],'#637e52');
    s.line([x-9,y-5],[x,y],'#99a365');
    s.line([x+2,y-11],[x,y],'#99a365');
  } else if (vessel==='coupe') {
    const twist: Point[] = [[x-6,y+3],[x-6,y-3],[x-3,y-7],[x+3,y-8],[x+8,y-5],[x+10,y-1],[x+13,y]];
    for (let j=0;j<3;j++) outline(s,twist.map(([a,b])=>[a,b+j]),j===2?'#ad6549':j===1?'#de9352':'#f1b361');
  }
}

const glass = {
  collins: { top:32, foot:119, w:18, bottom:15, depth:4 },
  rocks: { top:69, foot:119, w:34, bottom:29, depth:7 },
  coupe: { top:52, foot:93, w:41, bottom:4, depth:8 },
};

function drawVessel(s: PixelSurface, look: DrinkLook, vessel: Glassware): void {
  const cx = 141;
  const g = glass[vessel];
  const rim = ring(cx,g.top,g.w,g.depth);
  const base = ring(cx,g.foot,g.bottom,vessel==='coupe'?1:4);
  const edge = '#625963', silver = '#b5bab0', glint = '#faf1d8';
  const light = mixHex(look.color,'#fff1c9',.39), shade = mixHex(look.color,'#674454',.42);
  // Linen coaster and a warm directional shadow connect the sprites to the counter.
  s.polygon([[117,121],[158,119],[204,128],[211,134],[168,136],[120,129]],'#977568');
  const cloth: Point[] = [[100,117],[145,107],[181,120],[136,134]];
  s.polygon(cloth,'#8e6f68');
  s.polygon(cloth.map(([x,y])=>[x,y-2]),'#e4cdaa');
  outline(s,[[104,116],[137,128],[174,119]],'#b98e76');
  outline(s,[[109,115],[140,126],[169,118]],'#f4ddba');

  if (vessel==='coupe') {
    const foot = ring(cx,121,19,4);
    s.polygon(foot,'#888789');
    s.polygon(ring(cx,120,17,3),'#c3b6a6');
    s.line([cx-15,120],[cx-4,122],glint);
    s.polygon([[cx-4,89],[cx+4,89],[cx+2,97],[cx+2,115],[cx+9,120],[cx-9,120],[cx-2,116],[cx-2,97]],edge);
    s.rect(cx-1,92,2,24,silver);
    s.rect(cx-1,98,1,14,glint);
  }
  const middleY = vessel==='coupe' ? 74 : g.foot-10;
  const middleW = vessel==='coupe' ? 29 : g.bottom+1;
  const middle = ring(cx,middleY,middleW, vessel==='coupe'?5:4);
  const glassTones = ['#777983','#909399','#c1b9ae','#a6a9a3','#d3c9b6'];
  facets(s,rim,middle,glassTones);
  facets(s,middle,base,glassTones);
  s.polygon(rim,'#b6aba3');
  const topY = g.top+3, w = g.w-2;
  const top = ring(cx,topY,w,g.depth-1);
  const mid = ring(cx,middleY,middleW-2,vessel==='coupe'?4:3);
  const bottom = ring(cx,g.foot-(vessel==='coupe'?3:5),Math.max(2,g.bottom-2),3);
  const drinkTones = [shade,mixHex(look.color,'#82545a',.26),look.color,light,mixHex(look.color,'#c29a82',.24)];
  facets(s,top,mid,drinkTones);
  facets(s,mid,bottom,drinkTones);
  s.polygon(top,mixHex(look.color,'#fce3b7',.49));

  if (look.topping==='matcha') {
    const milkY = vessel==='coupe'?80:g.foot-Math.round((g.foot-topY)*.32);
    const mw = vessel==='coupe'?19:g.bottom-1;
    const milk = ring(cx,milkY,mw,3);
    milk[5][1]-=2; milk[4][1]+=2;
    facets(s,milk,bottom,['#b4a68c','#c5b596','#e3d1ac','#eedfbb','#d4c49f']);
  }
  if (look.topping==='pearls') {
    const pearls = vessel==='coupe' ? [[-8,82],[0,85],[6,81]] :
      [[-.69,.64],[-.45,.84],[-.36,.48],[-.1,.70],[.16,.92],[.33,.57],[.58,.8],[.70,.48],[.03,.4]]
        .map(([x,y])=>[x*g.bottom,g.foot-20+y*15]);
    for (const [dx,y] of pearls) {
      s.ellipse(Math.round(cx+dx),Math.round(y),2,2,'#64474b');
      s.rect(cx+dx-1,y-1,1,1,'#a77b6d');
    }
  }
  if (vessel==='collins') {
    // Paper straw with alternating printed bands.
    for (let j=0;j<23;j++) s.rect(cx+4+Math.floor(j/4),topY-j,3,1, j%8<3?'#a76358':'#f2e0bc');
    s.rect(cx+9,topY-22,3,1,'#71595b');
    ice(s,cx-10,topY-2,8,look.color);
    ice(s,cx,topY+1,7,look.color);
  } else if (vessel==='rocks') {
    ice(s,cx-11,topY-7,21,look.color);
  }
  // Polished lip, cut base and interrupted highlights follow the face of each glass.
  outline(s,[rim[6],rim[7],rim[0],rim[1]],edge);
  outline(s,[rim[2],rim[3],rim[4],rim[5],rim[6]],'#e4deca');
  outline(s,[rim[7],rim[0],[(rim[0][0]+rim[1][0])/2,g.top-g.depth]],glint);
  outline(s,[rim[2],middle[2],base[2]],edge);
  outline(s,[rim[6],middle[6],base[6]],'#ded8c5');
  if (vessel==='coupe') {
    outline(s,[[cx-33,66],[cx-24,75],[cx-20,77]],glint);
    outline(s,[[cx+26,76],[cx+16,84],[cx+9,87]],'#bdada2');
  } else {
    const lx = cx-g.w+4;
    s.rect(lx,topY+6,2,vessel==='rocks'?12:22,glint);
    s.rect(lx+1,topY+(vessel==='rocks'?21:37),1,7,'#eee0c7');
    const cuts = vessel==='rocks'?7:4;
    for (let i=0;i<cuts;i++) {
      const x=Math.round(cx-g.bottom+4+i*(2*g.bottom-8)/(cuts-1));
      s.line([x,g.foot-5],[x+1,g.foot],i%2 ? '#dcd9c2' : '#919698');
    }
    outline(s,[base[6],base[5],base[4],base[3]],'#958d8b');
    s.line([cx-g.bottom+3,g.foot+2],[cx-6,g.foot+4],glint);
  }
  garnish(s,look,vessel,cx-Math.round(w*.57),topY-1);
}

let cached: { key: string; image: HTMLCanvasElement } | undefined;

export function barPortrait(look: DrinkLook, vessel: Glassware, paper: string): HTMLCanvasElement {
  const key = [look.color,look.topping,vessel,paper].join('/');
  if (cached?.key === key) return cached.image;
  const s = new PixelSurface();
  streetside(s,paper);
  drawVessel(s,look,vessel);
  cached = { key,image:s.canvas };
  return s.canvas;
}

export function drawGlassSample(canvas: HTMLCanvasElement, look: DrinkLook, vessel: Glassware): void {
  const s = new PixelSurface();
  drawVessel(s,look,vessel);
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(s.canvas,91,6,100,128,23,0,54,70);
}
