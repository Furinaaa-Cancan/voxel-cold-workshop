export type Locale = 'en' | 'zh';

export type PrepStyle = 'berry' | 'stone' | 'citrus' | 'melon' | 'tropical' | 'slice';

export type BaseLiquidId = 'milk' | 'oat' | 'yogurt' | 'coconut' | 'ice';

export interface FlavorStats {
  sweet: number;
  tart: number;
  creamy: number;
  fresh: number;
  exotic: number;
}

export interface FruitFamily {
  id: string;
  zh: string;
  en: string;
  scientific: string;
  prep: PrepStyle;
}

export interface FruitEntry {
  id: string;
  family: string;
  name: string;
  shape: string;
  ripe: string;
  skinNote: string;
  note: string;
  prep: PrepStyle;
  skin: string[];
  flesh: string[];
  flavor: FlavorStats;
}

export interface AtlasIndex {
  version: string;
  count: number;
  groups: FruitFamily[];
  fruits: FruitEntry[];
}

export interface BaseLiquid {
  id: BaseLiquidId;
  en: string;
  zh: string;
  color: string;
  tint: string;
  creaminess: number;
  freshness: number;
  sweetness: number;
  viscosity: number;
}

export interface FruitSelection {
  id: string;
  parts: number; // Relative recipe weight, 1..1000
}

export interface MixConfig {
  fruits: FruitSelection[]; // 1..3 fruits
  base: BaseLiquidId;
  ice: number; // 0..100
  blend: number; // 20..100 (chunky -> velvety -> frothy)
}

export interface TextureSummary {
  key: 'chunky' | 'velvety' | 'frothy';
  en: string;
  zh: string;
}

export interface SimulationResult {
  config: MixConfig;
  resolvedFruits: Array<{ entry: FruitEntry; family: FruitFamily; parts: number; share: number }>;
  base: BaseLiquid;
  colors: string[]; // 4-stop mixed milkshake voxel palette
  chunkPalettes: string[][]; // per-fruit flesh palettes weighted by fruit list
  accent: string;
  pale: string;
  garnishColor: string;
  liquidBaseColor: string;
  flavor: FlavorStats;
  texture: TextureSummary;
  titleEn: string;
  titleZh: string;
  subtitleEn: string;
  subtitleZh: string;
  tastingNoteEn: string;
  tastingNoteZh: string;
  prepStyle: PrepStyle;
  wildScore: number;
}

export interface ShelfCup {
  id: string;
  titleEn: string;
  titleZh: string;
  colors: string[];
  accent: string;
  garnishColor: string;
  config: MixConfig;
}
