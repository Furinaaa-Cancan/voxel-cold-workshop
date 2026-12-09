import type {
  AtlasIndex,
  BaseLiquid,
  BaseLiquidId,
  FlavorStats,
  FruitEntry,
  FruitFamily,
  FruitSelection,
  MixConfig,
  PrepStyle,
  SimulationResult,
  TextureSummary,
} from '../types.js';

export const BASE_LIQUIDS: Record<BaseLiquidId, BaseLiquid> = {
  milk: {
    id: 'milk',
    en: 'Whole Milk',
    zh: '全脂牛奶',
    color: '#f5efd6',
    tint: '#f3ecd4',
    creaminess: 76,
    freshness: 52,
    sweetness: 30,
    viscosity: 0.62,
  },
  oat: {
    id: 'oat',
    en: 'Oat Milk',
    zh: '燕麦奶',
    color: '#eadbc0',
    tint: '#e6d5b8',
    creaminess: 70,
    freshness: 56,
    sweetness: 38,
    viscosity: 0.58,
  },
  yogurt: {
    id: 'yogurt',
    en: 'Greek Yogurt',
    zh: '浓稠酸奶',
    color: '#fbf7eb',
    tint: '#f8f2e2',
    creaminess: 94,
    freshness: 60,
    sweetness: 24,
    viscosity: 0.88,
  },
  coconut: {
    id: 'coconut',
    en: 'Coconut Milk',
    zh: '丝滑椰乳',
    color: '#ffffff',
    tint: '#f6f3eb',
    creaminess: 84,
    freshness: 68,
    sweetness: 42,
    viscosity: 0.72,
  },
  ice: {
    id: 'ice',
    en: 'Sparkling Ice',
    zh: '冰沙苏打',
    color: '#dceef4',
    tint: '#e6f3f7',
    creaminess: 18,
    freshness: 98,
    sweetness: 8,
    viscosity: 0.25,
  },
};

export const BASE_LIST: BaseLiquid[] = Object.values(BASE_LIQUIDS);

export interface CuratedPreset {
  id: string;
  en: string;
  zh: string;
  tagEn: string;
  tagZh: string;
  config: MixConfig;
}

export const CURATED_PRESETS: CuratedPreset[] = [
  {
    id: 'classic-avocado',
    en: 'Velvet Hass Avocado',
    zh: '丝绒哈斯牛油果奶昔',
    tagEn: 'SIGNATURE',
    tagZh: '招牌经典',
    config: {
      fruits: [{ id: 'AV-01_hass', parts: 2 }],
      base: 'milk',
      ice: 25,
      blend: 85,
    },
  },
  {
    id: 'strawberry-cloud',
    en: 'Florida Strawberry Cloud',
    zh: '佛罗里达草莓云朵昔',
    tagEn: 'BRIGHT & SWEET',
    tagZh: '清爽酸甜',
    config: {
      fruits: [
        { id: 'ST-01_florida_brilliance', parts: 2 },
        { id: 'BN-01_dwarf_cavendish', parts: 1 },
      ],
      base: 'yogurt',
      ice: 35,
      blend: 78,
    },
  },
  {
    id: 'tropical-sunset',
    en: 'Mango Passion Coconut',
    zh: '芒果百香果生椰昔',
    tagEn: 'TROPICAL',
    tagZh: '热带爆款',
    config: {
      fruits: [
        { id: 'MG-01_tommy_atkins', parts: 2 },
        { id: 'PF-01_purple_edulis', parts: 1 },
      ],
      base: 'coconut',
      ice: 45,
      blend: 70,
    },
  },
  {
    id: 'berry-galaxy',
    en: 'Pink Lemonade Blueberry',
    zh: '粉红蓝莓浆果银河',
    tagEn: 'BERRY MIX',
    tagZh: '莓果撞色',
    config: {
      fruits: [
        { id: 'BB-05_pink_lemonade', parts: 2 },
        { id: 'BB-03_chandler', parts: 1 },
        { id: 'DF-02_sin_espinas', parts: 1 },
      ],
      base: 'oat',
      ice: 40,
      blend: 64,
    },
  },
  {
    id: 'durian-dare',
    en: 'Kan Yao Durian Bomb',
    zh: '长柄榴莲厚椰暴击',
    tagEn: 'EXOTIC LAB',
    tagZh: '重口实验',
    config: {
      fruits: [
        { id: 'DU-01_kan_yao', parts: 2 },
        { id: 'MG-01_tommy_atkins', parts: 1 },
      ],
      base: 'coconut',
      ice: 20,
      blend: 92,
    },
  },
  {
    id: 'melon-cooler',
    en: 'Moon & Stars Melon Slush',
    zh: '星空西瓜青柠冰沙',
    tagEn: 'ICY SLUSH',
    tagZh: '酷爽冰沙',
    config: {
      fruits: [
        { id: 'WM-06_moon_and_stars', parts: 2 },
        { id: 'LM-05_variegated_pink', parts: 1 },
      ],
      base: 'ice',
      ice: 85,
      blend: 42,
    },
  },
];

export function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: [number, number, number]): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const k = clamp(t, 0, 1);
  return rgbToHex([
    ca[0] + (cb[0] - ca[0]) * k,
    ca[1] + (cb[1] - ca[1]) * k,
    ca[2] + (cb[2] - ca[2]) * k,
  ]);
}

function weightedAverageColor(samples: Array<{ hex: string; weight: number }>): string {
  let r = 0;
  let g = 0;
  let b = 0;
  let total = 0;
  for (const s of samples) {
    const rgb = hexToRgb(s.hex);
    r += rgb[0] * s.weight;
    g += rgb[1] * s.weight;
    b += rgb[2] * s.weight;
    total += s.weight;
  }
  if (total <= 0) return '#d4d89a';
  return rgbToHex([r / total, g / total, b / total]);
}

export function describeTexture(blend: number, ice: number): TextureSummary {
  if (blend < 48) {
    return {
      key: 'chunky',
      en: ice >= 65 ? 'Coarse Fruit Slush' : 'Chunky Fruit Bits',
      zh: ice >= 65 ? '粗粒水果冰沙' : '饱满果粒口感',
    };
  }
  if (blend < 84) {
    return {
      key: 'velvety',
      en: ice >= 65 ? 'Chilled Silk Frappe' : 'Velvety Smooth',
      zh: ice >= 65 ? '冰爽绵密沙冰' : '丝滑绵密奶昔',
    };
  }
  return {
    key: 'frothy',
    en: 'Whipped Micro-Froth',
    zh: '轻盈绵云奶泡',
  };
}

function buildTastingNotes(
  resolved: SimulationResult['resolvedFruits'],
  base: BaseLiquid,
  flavor: FlavorStats,
  texture: TextureSummary,
  wildScore: number,
): { en: string; zh: string } {
  const main = resolved[0];
  if (wildScore >= 76) {
    return {
      en: `Bold lab experiment! ${main.entry.name} leads a wild ${texture.en.toLowerCase()} pour over ${base.en.toLowerCase()}.`,
      zh: `大胆的实验室特调！${main.family.zh}（${main.entry.name}）领衔，搭配${base.zh}呈现极具个性的${texture.zh}。`,
    };
  }
  if (flavor.tart >= 68) {
    return {
      en: `Zesty and electric — bright acidity cuts through ${base.en.toLowerCase()} with a crisp ${texture.en.toLowerCase()} finish.`,
      zh: `明亮爽酸！鲜活果酸与${base.zh}平衡碰撞，收口清冽，带有${texture.zh}。`,
    };
  }
  if (flavor.creamy >= 75) {
    return {
      en: `Rich, spoon-thick indulgence. Natural fruit oils and ${base.en.toLowerCase()} whip into a cloud-soft cup.`,
      zh: `浓郁厚实！天然果脂与${base.zh}充分乳化，化作一杯云朵般的${texture.zh}。`,
    };
  }
  if (flavor.fresh >= 78) {
    return {
      en: `Light, juicy, and cooling — ideal for sunny afternoons with ${texture.en.toLowerCase()} texture.`,
      zh: `清甜解渴！高汁水感与冰爽尾韵相融，适合午后慢慢品尝的${texture.zh}。`,
    };
  }
  return {
    en: `Balanced small-batch blend of ${resolved.map((r) => r.family.en).join(' & ')} folded into ${base.en.toLowerCase()}.`,
    zh: `${resolved.map((r) => r.family.zh).join(' × ')}与${base.zh}小批量慢打而成，层次柔和均衡。`,
  };
}

export function simulateMix(atlas: AtlasIndex, input: MixConfig): SimulationResult {
  const fruitMap = new Map<string, FruitEntry>();
  const familyMap = new Map<string, FruitFamily>();
  for (const g of atlas.groups) familyMap.set(g.id, g);
  for (const f of atlas.fruits) fruitMap.set(f.id, f);

  const validSelections: FruitSelection[] = input.fruits
    .filter((s) => fruitMap.has(s.id))
    .slice(0, 3)
    .map((s) => ({ id: s.id, parts: clamp(Math.round(s.parts || 1), 1, 1000) }));

  if (validSelections.length === 0) {
    const fallback = fruitMap.has('AV-01_hass') ? 'AV-01_hass' : atlas.fruits[0].id;
    validSelections.push({ id: fallback, parts: 2 });
  }

  const totalParts = validSelections.reduce((acc, s) => acc + s.parts, 0);
  const base = BASE_LIQUIDS[input.base] ?? BASE_LIQUIDS.milk;
  const ice = clamp(Math.round(input.ice), 0, 100);
  const blend = clamp(Math.round(input.blend), 20, 100);
  const normalizedConfig: MixConfig = { fruits: validSelections, base: base.id, ice, blend };

  const resolvedFruits = validSelections.map((sel) => {
    const entry = fruitMap.get(sel.id)!;
    const family = familyMap.get(entry.family) ?? {
      id: entry.family,
      zh: entry.family,
      en: entry.family,
      scientific: '',
      prep: entry.prep,
    };
    return { entry, family, parts: sel.parts, share: sel.parts / totalParts };
  });

  // 1. Compute dynamic 4-stop milkshake color palette
  // Dilution from base liquid + froth lightening when blend > 80
  const baseDilution = base.id === 'ice' ? 0.16 : 0.30;
  const frothLift = Math.max(0, (blend - 75) / 25) * 0.14;
  const iceLift = (ice / 100) * 0.08;

  const avgFlesh = weightedAverageColor(
    resolvedFruits.map((r) => ({ hex: r.entry.flesh[0] ?? r.entry.skin[0], weight: r.share })),
  );
  const avgHighlight = weightedAverageColor(
    resolvedFruits.map((r) => ({
      hex: r.entry.flesh[1] ?? r.entry.flesh[0] ?? r.entry.skin[0],
      weight: r.share,
    })),
  );
  const avgDeep = weightedAverageColor(
    resolvedFruits.map((r) => ({
      hex: r.entry.flesh[2] ?? r.entry.skin[0] ?? r.entry.flesh[0],
      weight: r.share,
    })),
  );

  const coreColor = mixHex(avgFlesh, base.tint, baseDilution + iceLift);
  const lightColor = mixHex(avgHighlight, '#fffdf7', baseDilution * 0.7 + frothLift + iceLift);
  const midColor = mixHex(coreColor, lightColor, 0.45);
  const deepColor = mixHex(avgDeep, base.tint, baseDilution * 0.65);

  // When blend is low (chunky), preserve more contrast across the 4 stops
  const contrast = 1 - ((blend - 20) / 80) * 0.45;
  const colors = [
    mixHex(coreColor, deepColor, 0.55 * contrast),
    coreColor,
    midColor,
    mixHex(midColor, lightColor, 0.72),
  ];

  const accent = mixHex(avgDeep, '#2f3a34', 0.18);
  const pale = mixHex(lightColor, '#f7f3ea', 0.65);
  const garnishColor = resolvedFruits[0].entry.skin[0] ?? avgDeep;
  const chunkPalettes = resolvedFruits.map((r) => r.entry.flesh);

  // 2. Compute sensory flavor stats (0..100)
  const fruitFlavor = (key: keyof FlavorStats) =>
    resolvedFruits.reduce((acc, r) => acc + r.entry.flavor[key] * r.share, 0);

  const sweet = Math.round(clamp(fruitFlavor('sweet') * 0.8 + base.sweetness * 0.25 - ice * 0.08, 8, 99));
  const tart = Math.round(clamp(fruitFlavor('tart') * (base.id === 'yogurt' ? 1.08 : 0.92), 6, 99));
  const creamy = Math.round(
    clamp(
      fruitFlavor('creamy') * 0.52 + base.creaminess * 0.46 + (blend - 50) * 0.12 - ice * 0.22,
      8,
      99,
    ),
  );
  const fresh = Math.round(
    clamp(fruitFlavor('fresh') * 0.62 + base.freshness * 0.22 + ice * 0.28, 12, 99),
  );
  // Multi-fruit exotic combos boost the exotic/wild score!
  const distinctFamilies = new Set(resolvedFruits.map((r) => r.family.id)).size;
  const maxExotic = Math.max(...resolvedFruits.map((r) => r.entry.flavor.exotic));
  const exotic = Math.round(
    clamp(fruitFlavor('exotic') * 0.68 + maxExotic * 0.24 + (distinctFamilies - 1) * 9, 8, 99),
  );

  const flavor: FlavorStats = { sweet, tart, creamy, fresh, exotic };
  const texture = describeTexture(blend, ice);
  const notes = buildTastingNotes(resolvedFruits, base, flavor, texture, exotic);

  // 3. Human-friendly bilingual recipe names
  const primary = resolvedFruits[0];
  let titleEn: string;
  let titleZh: string;
  if (resolvedFruits.length === 1) {
    titleEn = `${primary.entry.name} ${primary.family.en} ${base.id === 'ice' ? 'Slush' : 'Shake'}`;
    titleZh = `${primary.family.zh}${base.id === 'ice' ? '冰沙' : base.id === 'coconut' ? '生椰昔' : '奶昔'}`;
  } else {
    const namesEn = resolvedFruits.map((r) => r.family.en);
    const namesZh = resolvedFruits.map((r) => r.family.zh);
    titleEn = `${namesEn.join(' × ')} ${base.id === 'ice' ? 'Slush' : 'Shake'}`;
    titleZh = `${namesZh.join(' × ')}${base.id === 'ice' ? '冰沙' : '奶昔'}`;
  }

  const subtitleEn = `${resolvedFruits.map((r) => r.entry.name).join(' + ')} · ${base.en}`.toUpperCase();
  const subtitleZh = `${resolvedFruits.map((r) => r.entry.name).join(' + ')} · ${base.zh}`;

  const prepStyle: PrepStyle = primary.family.prep;

  return {
    config: normalizedConfig,
    resolvedFruits,
    base,
    colors,
    chunkPalettes,
    accent,
    pale,
    garnishColor,
    liquidBaseColor: base.color,
    flavor,
    texture,
    titleEn,
    titleZh,
    subtitleEn,
    subtitleZh,
    tastingNoteEn: notes.en,
    tastingNoteZh: notes.zh,
    prepStyle,
    wildScore: exotic,
  };
}

export function encodeMixToParams(config: MixConfig, locale?: 'en' | 'zh', atlas?: AtlasIndex): string {
  const idToIndex = atlas ? new Map(atlas.fruits.map((f, idx) => [f.id, idx])) : null;
  const fruitSpec = config.fruits
    .map((f) => {
      const token = idToIndex && idToIndex.has(f.id) ? String(idToIndex.get(f.id)) : f.id;
      if (f.parts > 3) return token + '~' + Math.round(f.parts).toString(36);
      return f.parts > 1 ? `${token}x${f.parts}` : token;
    })
    .join('.');
  const parts = [
    `f=${fruitSpec}`,
    `b=${config.base}`,
    `i=${clamp(Math.round(config.ice), 0, 100)}`,
    `t=${clamp(Math.round(config.blend), 20, 100)}`,
  ];
  if (locale) parts.push(`lang=${locale}`);
  return parts.join('&');
}

export function decodeMixFromParams(search: string, atlas: AtlasIndex): MixConfig | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const rawFruits = params.get('f');
  if (!rawFruits) return null;

  const validIds = new Set(atlas.fruits.map((f) => f.id));
  const fruits: FruitSelection[] = [];
  for (const token of rawFruits.split(/[.,]/)) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^(.+?)(?:[:x]([1-3])|~([0-9a-z]{1,2}))$/);
    const rawId = match ? match[1] : trimmed;
    const rawParts = match?.[3] ? Number.parseInt(match[3], 36) : Number(match?.[2] ?? 1);
    let matchedId = '';
    if (/^\d+$/.test(rawId)) {
      const idx = Number.parseInt(rawId, 10);
      if (idx >= 0 && idx < atlas.fruits.length) matchedId = atlas.fruits[idx].id;
    } else if (validIds.has(rawId)) {
      matchedId = rawId;
    } else {
      const found = atlas.fruits.find((f) => f.id.startsWith(rawId));
      if (found) matchedId = found.id;
    }
    if (!matchedId || fruits.some((x) => x.id === matchedId)) continue;
    const parts = clamp(rawParts || 1, 1, 1000);
    fruits.push({ id: matchedId, parts });
    if (fruits.length >= 3) break;
  }
  if (fruits.length === 0) return null;

  const rawBase = params.get('b') as BaseLiquidId | null;
  const base: BaseLiquidId = rawBase && rawBase in BASE_LIQUIDS ? rawBase : 'milk';
  const ice = clamp(Number.parseInt(params.get('i') ?? '30', 10) || 0, 0, 100);
  const blend = clamp(Number.parseInt(params.get('t') ?? '75', 10) || 75, 20, 100);
  return { fruits, base, ice, blend };
}

export function pickRandomMix(atlas: AtlasIndex, rng: () => number = Math.random): MixConfig {
  const count = rng() < 0.25 ? 3 : 2;
  const chosen: FruitSelection[] = [];
  const usedFamilies = new Set<string>();
  let guard = 0;
  while (chosen.length < count && guard < 40) {
    guard++;
    const candidate = atlas.fruits[Math.floor(rng() * atlas.fruits.length)];
    if (usedFamilies.has(candidate.family)) continue;
    usedFamilies.add(candidate.family);
    chosen.push({ id: candidate.id, parts: chosen.length === 0 ? 2 : 1 });
  }
  const bases: BaseLiquidId[] = ['milk', 'oat', 'yogurt', 'coconut', 'ice'];
  const base = bases[Math.floor(rng() * bases.length)];
  const ice = Math.round(rng() * 14) * 5 + 10; // 10..80
  const blend = Math.round(rng() * 12) * 5 + 35; // 35..95
  return { fruits: chosen, base, ice, blend };
}
