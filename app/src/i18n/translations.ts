import type { Locale } from '../types.js';

export interface Strings {
  brandTitle: string;
  brandSub: string;
  statusReady: string;
  statusRunning: string;
  statusDone: string;
  tabLab: string;
  tabPresets: string;
  mixBasketTitle: string;
  mixBasketSub: string;
  randomMix: string;
  maxFruitsHint: string;
  addFruitHint: string;
  searchPlaceholder: string;
  allFamilies: string;
  showingCount: (shown: number, total: number) => string;
  baseLiquidLabel: string;
  iceLabel: string;
  blendLabel: string;
  blendChunky: string;
  blendVelvet: string;
  blendFrothy: string;
  stationPrep: string;
  stationBlend: string;
  stationServe: string;
  manualBlender: string;
  playStart: string;
  playPause: string;
  playResume: string;
  playAgain: string;
  jumpFinished: string;
  shareRecipe: string;
  qrMorph: string;
  qrBack: string;
  reset: string;
  speedSlow: string;
  speedNormal: string;
  speedFast: string;
  motionLabel: string;
  soundLabel: string;
  qualityLabel: string;
  on: string;
  off: string;
  qualityStd: string;
  qualityLite: string;
  dragHint: string;
  loadingStage: string;
  loadingGlb: string;
  flavorTitle: string;
  statSweet: string;
  statTart: string;
  statCreamy: string;
  statFresh: string;
  statExotic: string;
  shelfTitle: string;
  shelfEmpty: string;
  copiedToast: string;
  randomToast: string;
  addedToast: (name: string) => string;
  removedToast: (name: string) => string;
  maxToast: string;
  presetLoadedToast: (name: string) => string;
  qrPanelTitle: string;
  qrPanelNote: string;
  copyLink: string;
  saveQr: string;
  screenshot: string;
  screenshotSaved: string;
  manualPanelTitle: string;
  manualExit: string;
  manualContinue: string;
  manualStepOpen: string;
  manualStepLoad: string;
  manualStepClose: string;
  manualStepStart: string;
  manualStepStop: string;
  manualStepPour: string;
  steps: {
    whole: [string, string];
    wash: [string, string];
    cut: [string, string];
    dice: [string, string];
    load: [string, string];
    blend: [string, string];
    pour: [string, string];
    serve: [string, string];
  };
  disclaimer: string;
}

export const STRINGS: Record<Locale, Strings> = {
  en: {
    brandTitle: 'Voxel Cold Workshop',
    brandSub: '456-FRUIT MILKSHAKE SIMULATION LAB',
    statusReady: 'Ready to blend',
    statusRunning: 'Crafting...',
    statusDone: 'Served fresh',
    tabLab: '456 Fruit Lab',
    tabPresets: 'Curated Mixes',
    mixBasketTitle: 'Active Mix',
    mixBasketSub: 'Pick 1–3 fruits from 75 families',
    randomMix: 'Random Mix',
    maxFruitsHint: '3 / 3 fruits selected',
    addFruitHint: 'Click any fruit below to add',
    searchPlaceholder: 'Search 456 fruits (e.g. durian, mango, ST-01)...',
    allFamilies: 'All 75',
    showingCount: (shown, total) => `${shown} of ${total} cultivars`,
    baseLiquidLabel: 'Liquid Base',
    iceLabel: 'Ice Cubes',
    blendLabel: 'Blend Texture',
    blendChunky: 'Chunky',
    blendVelvet: 'Velvety',
    blendFrothy: 'Frothy',
    stationPrep: 'Prep',
    stationBlend: 'Blend',
    stationServe: 'Serve',
    manualBlender: 'Manual Blender',
    playStart: 'Start Blending',
    playPause: 'Pause',
    playResume: 'Resume',
    playAgain: 'Brew Again',
    jumpFinished: 'Preview Cup',
    shareRecipe: 'Share Link',
    qrMorph: '3D QR Card',
    qrBack: 'Back to Bench',
    reset: 'Reset',
    speedSlow: '0.5×',
    speedNormal: '1×',
    speedFast: '2×',
    motionLabel: 'Shake',
    soundLabel: 'Audio',
    qualityLabel: 'Quality',
    on: 'On',
    off: 'Off',
    qualityStd: 'HD',
    qualityLite: 'Lite',
    dragHint: 'Drag stage · 360° orbit',
    loadingStage: 'Warming up the workbench…',
    loadingGlb: 'Loading 3D fruit GLB…',
    flavorTitle: 'Flavor & Texture Lab',
    statSweet: 'Sweet',
    statTart: 'Tart',
    statCreamy: 'Creamy',
    statFresh: 'Fresh',
    statExotic: 'Exotic',
    shelfTitle: 'Serving Shelf',
    shelfEmpty: 'Your counter shelf is empty. Brew your first custom shake!',
    copiedToast: 'Recipe link copied — open it anywhere to replay this exact shake!',
    randomToast: 'Invented a surprise fruit combo!',
    addedToast: (name) => `Added ${name} to the mix`,
    removedToast: (name) => `Removed ${name}`,
    maxToast: 'Up to 3 fruits per shake — remove one first',
    presetLoadedToast: (name) => `Loaded "${name}"`,
    qrPanelTitle: 'Shareable Voxel Recipe QR',
    qrPanelNote: 'Scanning this voxel QR opens the workshop with your exact fruit combo, base & blend settings.',
    copyLink: 'Copy Recipe URL',
    saveQr: 'Save QR PNG',
    screenshot: 'Snapshot',
    screenshotSaved: 'Saved workbench snapshot PNG',
    manualPanelTitle: 'Blender · Manual Safety Sequence',
    manualExit: 'Exit ×',
    manualContinue: 'Auto-Finish',
    manualStepOpen: 'Dock & Open',
    manualStepLoad: 'Load & Pour',
    manualStepClose: 'Seal Lid',
    manualStepStart: 'Pulse Blend',
    manualStepStop: 'Stop Motor',
    manualStepPour: 'Uncap & Pour',
    steps: {
      whole: ['Whole Fruit', 'Real 3D voxel GLB cultivar(s) staged on the butcher-block counter.'],
      wash: ['Cold Rinse', 'Fresh chilled water cascades over the fruit skin before prep.'],
      cut: ['Trim & Slice', 'The workbench knife lifts from the wooden rail for a clean prep pass.'],
      dice: ['Cube Flesh', 'Fruit flesh is cubed into bright voxel chunks ready for the blender jar.'],
      load: ['Load & Pour Base', 'Fruit chunks, chosen liquid base, and ice cubes drop into the jar.'],
      blend: ['Vortex Blend', 'Lid locked — motor spins up as fruit chunks merge into your custom shade.'],
      pour: ['Pour Into Glass', 'Jar lifts and pours a smooth voxel stream straight into the chilled glass.'],
      serve: ['Served Fresh', 'Garnish and straw placed. Ready to taste, snapshot, or share as a 3D QR!'],
    },
    disclaimer: 'Open-source 3D Fruit Milkshake Lab · 456 CC BY 4.0 GLB models',
  },
  zh: {
    brandTitle: '体素冷饮工坊',
    brandSub: '456 款水果奶昔 3D 仿真实验室',
    statusReady: '随时开工',
    statusRunning: '制作中…',
    statusDone: '新鲜出品',
    tabLab: '456 水果实验室',
    tabPresets: '精选配方',
    mixBasketTitle: '当前配方篮',
    mixBasketSub: '从 75 类水果中自由混搭 1–3 种',
    randomMix: '随机盲盒',
    maxFruitsHint: '已选满 3 / 3 种水果',
    addFruitHint: '点击下方任意品种加入混搭',
    searchPlaceholder: '搜索 456 款水果（如 榴莲、草莓、ST-01）…',
    allFamilies: '全部 75 类',
    showingCount: (shown, total) => `显示 ${shown} / ${total} 个品种`,
    baseLiquidLabel: '乳基底 / 液底',
    iceLabel: '冰块比例',
    blendLabel: '搅打细腻度',
    blendChunky: '带果粒',
    blendVelvet: '绵密丝滑',
    blendFrothy: '轻盈奶泡',
    stationPrep: '备料',
    stationBlend: '搅打',
    stationServe: '出品',
    manualBlender: '手动工位',
    playStart: '开始制作',
    playPause: '暂停',
    playResume: '继续制作',
    playAgain: '再来一杯',
    jumpFinished: '看成品',
    shareRecipe: '复制配方链接',
    qrMorph: '3D 配方码',
    qrBack: '回到工作台',
    reset: '重置',
    speedSlow: '0.5×',
    speedNormal: '1×',
    speedFast: '2×',
    motionLabel: '震动',
    soundLabel: '音效',
    qualityLabel: '画质',
    on: '开',
    off: '关',
    qualityStd: '标准',
    qualityLite: '省电',
    dragHint: '拖动工作台 · 360° 环视',
    loadingStage: '工作台准备中…',
    loadingGlb: '正在加载 3D 水果模型…',
    flavorTitle: '风味与口感仿真',
    statSweet: '甜度',
    statTart: '酸度',
    statCreamy: '绵密',
    statFresh: '清爽',
    statExotic: '猎奇',
    shelfTitle: '成品展示架',
    shelfEmpty: '展示架还空着，先调制你的第一杯水果奶昔吧！',
    copiedToast: '专属配方链接已复制，发给朋友即可复现这杯奶昔！',
    randomToast: '已为你随机调出一杯盲盒水果奶昔！',
    addedToast: (name) => `已加入「${name}」`,
    removedToast: (name) => `已移出「${name}」`,
    maxToast: '每杯最多混搭 3 种水果，先移除一个吧',
    presetLoadedToast: (name) => `已载入精选配方「${name}」`,
    qrPanelTitle: '可复现体素配方二维码',
    qrPanelNote: '扫码打开即可直接还原你刚调制的水果品种、基底和搅打参数。',
    copyLink: '复制配方网址',
    saveQr: '保存二维码 PNG',
    screenshot: '截图留念',
    screenshotSaved: '已保存工作台高清截图',
    manualPanelTitle: '搅拌机 · 手动安全流程',
    manualExit: '退出工位 ×',
    manualContinue: '交回自动出品',
    manualStepOpen: '就位 · 开盖',
    manualStepLoad: '投料 · 加基底',
    manualStepClose: '合上杯盖',
    manualStepStart: '启动搅打',
    manualStepStop: '停机稳住',
    manualStepPour: '开盖 · 倒出',
    steps: {
      whole: ['原果登场', '直接加载真实 3D 体素水果 GLB 模型，立在木质工作台上。'],
      wash: ['冷水冲洗', '一壶清水淋过果皮，洗去浮尘后准备切配。'],
      cut: ['起刀切配', '刀具从挂架飞至案板上方，按果型完成利落切分。'],
      dice: ['整理果块', '不同品种果肉保留各自本色，整齐切成体素小块待投料。'],
      load: ['投料 · 加基底', '果块、所选基底液与冰块依次落入搅拌杯中。'],
      blend: ['旋涡搅打', '杯盖合稳启动，多果果块按搅打细腻度实时融合成专属奶昔色。'],
      pour: ['倒入杯中', '停机提壶，绵密的体素奶昔顺着壶嘴稳稳注入冰镇玻璃杯。'],
      serve: ['新鲜出品', '插好吸管与装饰，可截图留念或一键变形为 3D 配方二维码分享！'],
    },
    disclaimer: '开源 3D 水果奶昔仿真实验室 · 456 款 CC BY 4.0 体素模型',
  },
};

export function detectLocale(): Locale {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('lang');
    if (q === 'en' || q === 'zh') return q;
    const saved = window.localStorage?.getItem('vcw-lang');
    if (saved === 'en' || saved === 'zh') return saved;
  }
  if (typeof navigator !== 'undefined' && /^zh/i.test(navigator.language || '')) {
    return 'zh';
  }
  return 'en';
}
