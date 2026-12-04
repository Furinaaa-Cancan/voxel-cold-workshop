import type {
  AtlasIndex,
  BaseLiquidId,
  Locale,
  SimulationResult,
  TextureSummary,
} from '../types.js';

export interface CustomerOrder {
  id: string;
  customerEn: string;
  customerZh: string;
  titleEn: string;
  titleZh: string;
  promptEn: string;
  promptZh: string;
  requiredFamilyId?: string;
  preferredBase?: BaseLiquidId;
  targetTexture: TextureSummary['key'];
  targetFlavor?: {
    key: 'sweet' | 'tart' | 'creamy' | 'fresh' | 'exotic';
    min: number;
  };
  minIce?: number;
  maxIce?: number;
  rewardCoins: number;
}

export interface CraftMetrics {
  rinseScore: number; // 0..100
  sliceScore: number; // 0..100
  pourScore: number; // 0..100
  blendScore: number; // 0..100
}

export interface OrderEvaluation {
  totalScore: number; // 0..100
  recipeScore: number; // 0..55
  craftScore: number; // 0..45
  rank: 'S' | 'A' | 'B' | 'C';
  coins: number;
  matchedChecks: Array<{ ok: boolean; en: string; zh: string }>;
  reactionEn: string;
  reactionZh: string;
}

export interface ShopProgress {
  coins: number;
  served: number;
  streak: number;
  bestStreak: number;
  unlockedFamilies: string[];
}

const CUSTOMERS: Array<[string, string]> = [
  ['Mina', '米娜'],
  ['Kenji', '健二'],
  ['Sora', '小空'],
  ['Clara', '克拉拉'],
  ['Aoi', '葵'],
  ['Leo', '里奥'],
  ['Yuki', '由纪'],
  ['Hana', '小花'],
  ['Noah', '诺亚'],
  ['Lin', '阿林'],
];

const POPULAR_FAMILIES = [
  'strawberry',
  'mango',
  'avocado',
  'watermelon',
  'blueberry',
  'peach',
  'banana',
  'kiwifruit',
  'pineapple',
  'durian',
  'passionfruit',
  'dragonfruit',
  'lychee',
  'cherry',
  'lemon',
  'raspberry',
  'melon',
  'grape',
];

const BASE_LABELS: Record<BaseLiquidId, [string, string]> = {
  milk: ['Whole Milk', '全脂牛奶'],
  oat: ['Oat Milk', '燕麦奶'],
  yogurt: ['Greek Yogurt', '浓稠酸奶'],
  coconut: ['Coconut Milk', '丝滑椰乳'],
  ice: ['Sparkling Ice', '冰沙苏打'],
};

const TEXTURE_LABELS: Record<TextureSummary['key'], [string, string]> = {
  chunky: ['Chunky Bits', '带果粒'],
  velvety: ['Velvety Smooth', '绵密丝滑'],
  frothy: ['Whipped Froth', '轻盈奶泡'],
};

const FLAVOR_LABELS: Record<'sweet' | 'tart' | 'creamy' | 'fresh' | 'exotic', [string, string]> = {
  sweet: ['Sweetness', '甜度'],
  tart: ['Acidity', '酸爽度'],
  creamy: ['Creaminess', '绵密度'],
  fresh: ['Freshness', '清爽度'],
  exotic: ['Exotic Vibe', '猎奇风味'],
};

export function generateOrder(
  atlas: AtlasIndex,
  orderNumber: number,
  rng: () => number = Math.random,
): CustomerOrder {
  const [customerEn, customerZh] = CUSTOMERS[Math.floor(rng() * CUSTOMERS.length)];
  const familyMap = new Map(atlas.groups.map((g) => [g.id, g]));

  // Escalate variety gently: early orders use familiar popular fruits, later orders draw from all 75 families!
  const useAnyFamily = orderNumber >= 3 && rng() < 0.45;
  const pool = useAnyFamily
    ? atlas.groups.map((g) => g.id)
    : POPULAR_FAMILIES.filter((id) => familyMap.has(id));
  const pickedFamId = pool[Math.floor(rng() * pool.length)] ?? atlas.groups[0].id;
  const fam = familyMap.get(pickedFamId)!;

  const textures: TextureSummary['key'][] = ['chunky', 'velvety', 'frothy'];
  const targetTexture = textures[Math.floor(rng() * textures.length)];
  const [texEn, texZh] = TEXTURE_LABELS[targetTexture];

  const bases: BaseLiquidId[] = ['milk', 'oat', 'yogurt', 'coconut', 'ice'];
  const preferredBase = bases[Math.floor(rng() * bases.length)];
  const [baseEn, baseZh] = BASE_LABELS[preferredBase];

  const pattern = orderNumber % 3;

  if (pattern === 1) {
    // Pattern 1: Specific fruit family + base + texture
    return {
      id: `ord-${orderNumber}-${pickedFamId}`,
      customerEn,
      customerZh,
      titleEn: `${fam.en} Craving`,
      titleZh: `${fam.zh}点单`,
      promptEn: `I'd love a ${texEn.toLowerCase()} ${fam.en.toLowerCase()} drink made with ${baseEn.toLowerCase()}!`,
      promptZh: `想要一杯用${baseZh}打的${fam.zh}，口感要${texZh}！`,
      requiredFamilyId: fam.id,
      preferredBase,
      targetTexture,
      rewardCoins: 35 + Math.min(30, orderNumber * 3),
    };
  }

  if (pattern === 2) {
    // Pattern 2: Flavor challenge (any fruits from 456!) + ice/texture
    const flavors: Array<{
      key: 'sweet' | 'tart' | 'creamy' | 'fresh' | 'exotic';
      min: number;
      en: string;
      zh: string;
    }> = [
      { key: 'creamy', min: 70, en: 'super creamy & rich', zh: '浓郁顺滑、奶香厚实' },
      { key: 'fresh', min: 72, en: 'bright, icy & refreshing', zh: '清爽解渴、果香冰凉' },
      { key: 'tart', min: 55, en: 'zesty with a lively tang', zh: '酸甜开胃、带鲜活果酸' },
      { key: 'sweet', min: 76, en: 'sweet & comforting', zh: '香甜治愈、幸福感拉满' },
      { key: 'exotic', min: 65, en: 'adventurous & exotic', zh: '猎奇小众、想尝点稀罕水果' },
    ];
    const pick = flavors[Math.floor(rng() * flavors.length)];
    return {
      id: `ord-${orderNumber}-${pick.key}`,
      customerEn,
      customerZh,
      titleEn: `${FLAVOR_LABELS[pick.key][0]} Challenge`,
      titleZh: `${FLAVOR_LABELS[pick.key][1]}特调`,
      promptEn: `Surprise me with something ${pick.en} — aim for a ${texEn.toLowerCase()} finish!`,
      promptZh: `自由发挥一杯${pick.zh}的奶昔，记得打出${texZh}的口感！`,
      targetFlavor: { key: pick.key, min: pick.min },
      targetTexture,
      minIce: pick.key === 'fresh' ? 40 : undefined,
      rewardCoins: 42 + Math.min(35, orderNumber * 3),
    };
  }

  // Pattern 0: Fusion combo (specific fruit family + flavor target)
  const flavorKey: 'sweet' | 'fresh' | 'creamy' = rng() < 0.33 ? 'creamy' : rng() < 0.66 ? 'fresh' : 'sweet';
  return {
    id: `ord-${orderNumber}-fusion-${pickedFamId}`,
    customerEn,
    customerZh,
    titleEn: `${fam.en} Lab Special`,
    titleZh: `${fam.zh}创意混搭`,
    promptEn: `Build a ${texEn.toLowerCase()} blend featuring ${fam.en.toLowerCase()} with high ${FLAVOR_LABELS[flavorKey][0].toLowerCase()}.`,
    promptZh: `以${fam.zh}为主角做一杯${texZh}特调，突出${FLAVOR_LABELS[flavorKey][1]}！`,
    requiredFamilyId: fam.id,
    targetFlavor: { key: flavorKey, min: 62 },
    targetTexture,
    rewardCoins: 48 + Math.min(40, orderNumber * 4),
  };
}

export function evaluateOrder(
  order: CustomerOrder,
  sim: SimulationResult,
  craft: CraftMetrics,
  atlas: AtlasIndex,
  streak: number,
): OrderEvaluation {
  const familyMap = new Map(atlas.groups.map((g) => [g.id, g]));
  const checks: Array<{ ok: boolean; weight: number; en: string; zh: string }> = [];

  if (order.requiredFamilyId) {
    const fam = familyMap.get(order.requiredFamilyId);
    const hasFam = sim.resolvedFruits.some((f) => f.family.id === order.requiredFamilyId);
    checks.push({
      ok: hasFam,
      weight: 26,
      en: `Includes ${fam?.en ?? order.requiredFamilyId}`,
      zh: `包含${fam?.zh ?? order.requiredFamilyId}`,
    });
  }

  if (order.preferredBase) {
    const [bEn, bZh] = BASE_LABELS[order.preferredBase];
    checks.push({
      ok: sim.base.id === order.preferredBase,
      weight: 14,
      en: `Base: ${bEn}`,
      zh: `基底：${bZh}`,
    });
  }

  if (order.targetFlavor) {
    const { key, min } = order.targetFlavor;
    const actual = sim.flavor[key];
    const [fEn, fZh] = FLAVOR_LABELS[key];
    checks.push({
      ok: actual >= min,
      weight: 22,
      en: `${fEn} ${actual} (target ≥ ${min})`,
      zh: `${fZh} ${actual}（目标 ≥ ${min}）`,
    });
  }

  if (order.minIce !== undefined) {
    checks.push({
      ok: sim.config.ice >= order.minIce,
      weight: 10,
      en: `Ice ${sim.config.ice}% (≥ ${order.minIce}%)`,
      zh: `冰块 ${sim.config.ice}%（≥ ${order.minIce}%）`,
    });
  }

  const [tEn, tZh] = TEXTURE_LABELS[order.targetTexture];
  checks.push({
    ok: sim.texture.key === order.targetTexture,
    weight: 15,
    en: `Texture: ${tEn}`,
    zh: `口感：${tZh}`,
  });

  const totalWeight = checks.reduce((s, c) => s + c.weight, 0) || 1;
  const earnedWeight = checks.reduce((s, c) => s + (c.ok ? c.weight : 0), 0);
  const recipeScore = Math.round((earnedWeight / totalWeight) * 55);

  const craftAvg =
    craft.rinseScore * 0.2 +
    craft.sliceScore * 0.2 +
    craft.pourScore * 0.25 +
    craft.blendScore * 0.35;
  const craftScore = Math.round((Math.max(0, Math.min(100, craftAvg)) / 100) * 45);
  const totalScore = Math.max(0, Math.min(100, recipeScore + craftScore));

  const rank: OrderEvaluation['rank'] =
    totalScore >= 90 ? 'S' : totalScore >= 78 ? 'A' : totalScore >= 60 ? 'B' : 'C';

  const rankMult = rank === 'S' ? 1.4 : rank === 'A' ? 1.15 : rank === 'B' ? 0.85 : 0.5;
  const streakBonus = rank === 'S' || rank === 'A' ? Math.min(25, streak * 5) : 0;
  const coins = Math.round(order.rewardCoins * rankMult + streakBonus);

  const reactions: Record<OrderEvaluation['rank'], [string, string]> = {
    S: [
      `"Unreal! Best ${sim.titleEn.toLowerCase()} I've ever tasted!"`,
      `“太绝了！这是我喝过最惊艳的${sim.titleZh}！”`,
    ],
    A: [
      `"Spot on — super smooth and refreshing. I'll be back!"`,
      `“风味刚刚好，口感很舒服，下次还来！”`,
    ],
    B: [
      `"Not bad! A bit different from what I imagined, still tasty."`,
      `“还不错！和我想的略微有点差别，但挺好喝的。”`,
    ],
    C: [
      `"Whoa, unexpected twist... maybe check my order note next time!"`,
      `“哇，好意外的味道……下次记得看一眼我的要求哦！”`,
    ],
  };

  return {
    totalScore,
    recipeScore,
    craftScore,
    rank,
    coins,
    matchedChecks: checks.map(({ ok, en, zh }) => ({ ok, en, zh })),
    reactionEn: reactions[rank][0],
    reactionZh: reactions[rank][1],
  };
}

export function loadProgress(): ShopProgress {
  const empty: ShopProgress = { coins: 0, served: 0, streak: 0, bestStreak: 0, unlockedFamilies: [] };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem('vcw-shop-progress');
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<ShopProgress>;
    return {
      coins: Number(parsed.coins) || 0,
      served: Number(parsed.served) || 0,
      streak: Number(parsed.streak) || 0,
      bestStreak: Number(parsed.bestStreak) || 0,
      unlockedFamilies: Array.isArray(parsed.unlockedFamilies) ? parsed.unlockedFamilies.map(String) : [],
    };
  } catch {
    return empty;
  }
}

export function saveProgress(p: ShopProgress): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem('vcw-shop-progress', JSON.stringify(p));
  } catch {}
}

export function formatRequirementBadges(order: CustomerOrder, atlas: AtlasIndex, locale: Locale): string[] {
  const famMap = new Map(atlas.groups.map((g) => [g.id, g]));
  const badges: string[] = [];
  if (order.requiredFamilyId) {
    const fam = famMap.get(order.requiredFamilyId);
    if (fam) badges.push(locale === 'zh' ? `必选：${fam.zh}` : `Fruit: ${fam.en}`);
  }
  if (order.preferredBase) {
    const [bEn, bZh] = BASE_LABELS[order.preferredBase];
    badges.push(locale === 'zh' ? `基底：${bZh}` : `Base: ${bEn}`);
  }
  if (order.targetFlavor) {
    const [fEn, fZh] = FLAVOR_LABELS[order.targetFlavor.key];
    badges.push(locale === 'zh' ? `${fZh} ≥ ${order.targetFlavor.min}` : `${fEn} ≥ ${order.targetFlavor.min}`);
  }
  const [tEn, tZh] = TEXTURE_LABELS[order.targetTexture];
  badges.push(locale === 'zh' ? `口感：${tZh}` : `Texture: ${tEn}`);
  return badges;
}
