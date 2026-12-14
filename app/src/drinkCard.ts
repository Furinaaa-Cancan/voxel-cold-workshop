import './drinkCard.css';
import { drawGlassSample } from './ui/pixelBar.js';
import { detectLocale } from './i18n/translations.js';
import { rgbToHex } from './simulation/engine.js';
import { drawDrinkPrint, type DrinkLook, type Glassware } from './ui/drinkPrint.js';
import { loadBookletPhotos } from './ui/bookletPhotos.js';

const zh = detectLocale() === 'zh';
const t = (cn: string, en: string) => zh ? cn : en;
function element<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}
const drinks: Array<DrinkLook & { name: string }> = [
  { name: t('珍珠奶茶','Pearl Milk Tea'), color: '#c3966d', topping: 'pearls' },
  { name: t('抹茶拿铁','Matcha Latte'), color: '#91a368', topping: 'matcha' },
  { name: t('草莓奶昔','Strawberry Shake'), color: '#de8499', topping: 'berry' },
  { name: t('芒果椰乳','Mango Coconut'), color: '#edb353', topping: 'mango' },
];
const imported = new URLSearchParams(location.hash.slice(1));
const color = imported.get('color') ?? '';
const hasRecipe = /^#[0-9a-f]{6}$/i.test(color);
if (hasRecipe) drinks.unshift({ name: t('我的街角特调','My Shop Special'), color, topping: 'house' });

document.documentElement.lang = zh ? 'zh-CN' : 'en';
document.title = t('饮品配卡','Drink Cards') + ' · COOL Corner';
if (!zh) {
  document.querySelectorAll<HTMLElement>('[data-en]').forEach(el => el.textContent = el.dataset.en!);
  document.querySelectorAll<HTMLInputElement>('[data-placeholder]').forEach(el => el.placeholder = el.dataset.placeholder!);
}

const card = element<HTMLCanvasElement>('card');
card.ariaLabel = t('饮品配卡预览','Drink card preview');
const drink = element<HTMLSelectElement>('drink');
for (const [i, style] of drinks.entries()) drink.add(new Option(style.name,String(i)));
const liquid = element<HTMLInputElement>('liquid');
liquid.value = drinks[0].color;
const name = element<HTMLInputElement>('name');
const note = element<HTMLInputElement>('note');
const author = element<HTMLInputElement>('author');
name.value = (hasRecipe && imported.get('title') || drinks[0].name).slice(0,36);
note.value = (hasRecipe && imported.get('note') || '').slice(0,54);
author.value = (hasRecipe && imported.get('author') || '').slice(0,20);
const date = new Date();
const stamp = [date.getFullYear(),date.getMonth()+1,date.getDate()].map(v => String(v).padStart(2,'0')).join('.');
let paper = '#d7b5a0';
let vessel: Glassware = 'collins';
const glassLabels: Record<Glassware, string> = {
  collins: t('柯林斯杯', 'Collins'), rocks: t('岩石杯', 'Rocks'), coupe: t('碟形杯', 'Coupe'),
};
const exportBtn = element<HTMLButtonElement>('export');
const status = element('status');
const glassOptions = Array.from(document.querySelectorAll<HTMLInputElement>('input[name=glass]'));
let sampleKey = '';
function paint(): void {
  const style = drinks[drink.selectedIndex];
  const color = liquid.value;
  const key = style.topping + color;
  if (sampleKey !== key) {
    for (const option of glassOptions) {
      const preview = option.parentElement!.querySelector('canvas')!;
      drawGlassSample(preview, { ...style, color }, option.value as Glassware);
    }
    sampleKey = key;
  }
  drawDrinkPrint(card, {
    ...style, vessel, glassLabel: glassLabels[vessel], color, paper, date: stamp,
    title: name.value.trim() || style.name, note: note.value.trim(), signature: author.value.trim(),
  });
  exportBtn.disabled = false;
}
for (const option of glassOptions) {
  option.addEventListener('change', () => {
    vessel = option.value as Glassware;
    paint();
  });
}
let lastDrink = drinks[0].name;
drink.addEventListener('change', () => {
  if (!name.value.trim() || name.value === lastDrink) name.value = drinks[drink.selectedIndex].name;
  liquid.value = drinks[drink.selectedIndex].color;
  lastDrink = drinks[drink.selectedIndex].name;
  paint();
});
for (const input of [name, note, author, liquid]) input.addEventListener('input',paint);

function swatch(host: HTMLElement, hex: string, label: string): void {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'swatch';
  btn.dataset.color = hex;
  btn.style.setProperty('--color',hex);
  btn.title = label;
  btn.ariaLabel = label;
  btn.setAttribute('aria-pressed',String(hex === paper));
  btn.onclick = () => {
    paper = hex;
    element('selected-paper').textContent = label;
    document.querySelectorAll<HTMLElement>('.swatch').forEach(el => el.setAttribute('aria-pressed',String(el.dataset.color === paper)));
    paint();
  };
  host.append(btn);
}
const palette = element('palette');
const papers = [
  ['#d7b5a0',t('奶茶','Milk tea')], ['#bcc7ac',t('鼠尾草','Sage')], ['#e1b4c1',t('樱粉','Blush')],
  ['#adc7d4',t('水蓝','Sky')], ['#e5cb96',t('麦芽','Malt')],
];
for (const [hex,label] of papers) swatch(palette,hex,label);
element('selected-paper').textContent = papers[0][1];
paint();

const photo = element<HTMLInputElement>('photo');
const reference = element<HTMLImageElement>('reference-image');
const remove = element<HTMLButtonElement>('remove-photo');
const sampled = element('sampled');
const photoColors = element('photo-colors');
const picker = document.querySelector<HTMLLabelElement>('.pick-photo')!;
picker.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); photo.click(); }
});

// Count nearby RGB colors in a small local copy, then keep distinct frequent shades.
function photoPalette(img: HTMLImageElement): string[] {
  const sample = document.createElement('canvas');
  sample.width = sample.height = 48;
  const ctx = sample.getContext('2d')!;
  ctx.drawImage(img,0,0,48,48);
  const data = ctx.getImageData(0,0,48,48).data;
  const counts = new Map<number,{ n: number; r: number; g: number; b: number }>();
  for (let i=0;i<data.length;i+=4) {
    if (data[i+3] < 128) continue;
    const [r,g,b] = [data[i],data[i+1],data[i+2]];
    const key = (r>>5)*64 + (g>>5)*8 + (b>>5);
    const bin = counts.get(key) ?? { n:0,r:0,g:0,b:0 };
    bin.n++; bin.r+=r; bin.g+=g; bin.b+=b;
    counts.set(key,bin);
  }
  const picked: Array<[number,number,number]> = [];
  for (const bin of [...counts.values()].sort((a,b) => b.n-a.n)) {
    const rgb: [number,number,number] = [bin.r/bin.n,bin.g/bin.n,bin.b/bin.n];
    if (picked.every(c => Math.hypot(c[0]-rgb[0],c[1]-rgb[1],c[2]-rgb[2]) > 58)) picked.push(rgb);
    if (picked.length === 4) break;
  }
  return picked.map(rgbToHex);
}

let referenceUrl = '';
let photoVersion = 0;
async function showReference(url:string, fromBook:boolean) {
  const version = ++photoVersion;
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    if (version !== photoVersion) { URL.revokeObjectURL(url); return; }
    const colors = photoPalette(image);
    URL.revokeObjectURL(referenceUrl);
    referenceUrl = url;
    reference.src = url;
    reference.alt = fromBook ? t('手作小册子的成品照','Finished drink from your booklet') : t('用于搭配的原照','Your reference photo');
    reference.hidden = remove.hidden = false;
    element('proof-sheet').classList.add('paired');
    photoColors.replaceChildren();
    for (const hex of colors) swatch(photoColors,hex,t('照片取色 ','Photo color ')+hex);
    sampled.hidden = colors.length === 0;
    picker.textContent = fromBook ? t('换成自己的照片','Use your own photo') : t('换一张照片','Change reference photo');
    status.textContent = '';
  } catch {
    URL.revokeObjectURL(url);
    if (version === photoVersion) status.textContent = t('浏览器无法读取这张照片，请试试 JPG 或 PNG。','Could not read this photo. Try a JPEG or PNG.');
  }
  if (version === photoVersion) photo.value = '';
}
photo.onchange = () => {
  const file = photo.files?.[0];
  if (file) void showReference(URL.createObjectURL(file),false);
};
// Resolve only local album entries. A file picked while the album opens
// always wins, and no image bytes are passed in the link.
const book = imported.get('book');
if (hasRecipe && book && /^z-\d+$/.test(book)) {
  void loadBookletPhotos(book).then(album=>{
    if (!photoVersion && album && /^data:image\/(jpeg|png);base64,/.test(album.heroSnapshot)) {
      void showReference(album.heroSnapshot,true);
    }
  });
}
remove.onclick = () => {
  photoVersion++;
  URL.revokeObjectURL(referenceUrl);
  referenceUrl = '';
  reference.removeAttribute('src');
  element('proof-sheet').classList.remove('paired');
  reference.hidden = remove.hidden = sampled.hidden = true;
  photoColors.replaceChildren();
  // Keep a selected photo color available when its reference is removed.
  if (!palette.querySelector(`[data-color="${paper}"]`)) {
    swatch(palette,paper,t('选用的照片色','Selected photo color'));
  }
  photo.value = '';
  status.textContent = '';
  picker.textContent = t('选择一张参考照片','Choose a reference photo');
};

const dialog = element<HTMLDialogElement>('result');
const share = element<HTMLButtonElement>('share');
const shareStatus = element('share-status');
const output = element<HTMLImageElement>('png');
const download = element<HTMLAnchorElement>('download');
let pngUrl = '';
let fileToShare: File | null = null;
exportBtn.onclick = async () => {
  exportBtn.disabled = true;
  status.textContent = '';
  try {
    const blob = await new Promise<Blob | null>(resolve => card.toBlob(resolve,'image/png'));
    if (!blob) throw new Error('PNG');
    URL.revokeObjectURL(pngUrl);
    pngUrl = URL.createObjectURL(blob);
    output.src = download.href = pngUrl;
    download.download = (name.value.trim() || drinks[drink.selectedIndex].name).replace(/[\\/:*?"<>|]/g,'-') + '.png';
    fileToShare = new File([blob],download.download,{type:'image/png'});
    share.hidden = !navigator.canShare?.({files:[fileToShare]});
    shareStatus.textContent = '';
    dialog.showModal();
  } catch {
    status.textContent = t('这次出图未完成，请再试一次。','Could not export the card. Please try again.');
  } finally { exportBtn.disabled = false; }
};
share.onclick = async () => {
  if (!fileToShare) return;
  try { await navigator.share({files:[fileToShare]}); }
  catch (err) {
    if (!(err instanceof DOMException && err.name === 'AbortError')) shareStatus.textContent = t('请使用「保存 PNG」保存这张配卡。','Use Save PNG to keep this card.');
  }
};
