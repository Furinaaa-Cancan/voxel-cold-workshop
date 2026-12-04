import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type { AtlasIndex } from '../types.ts';
import { simulateMix } from '../simulation/engine.ts';
import { evaluateOrder, generateOrder } from './orders.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const atlas: AtlasIndex = JSON.parse(
  fs.readFileSync(path.resolve(here, '../../public/atlas/catalog-index.json'), 'utf8'),
);

test('generateOrder creates valid orders across patterns', () => {
  let seed = 1337;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let i = 1; i <= 12; i++) {
    const ord = generateOrder(atlas, i, rng);
    assert.ok(ord.promptEn.length > 0 && ord.promptZh.length > 0);
    assert.ok(ord.rewardCoins >= 35);
  }
});

test('evaluateOrder awards S rank when recipe and craft precision both match', () => {
  const order = {
    id: 'test-1',
    customerEn: 'Mina',
    customerZh: '米娜',
    titleEn: 'Avocado Craving',
    titleZh: '牛油果点单',
    promptEn: 'Velvety avocado with whole milk!',
    promptZh: '丝滑全脂牛油果奶昔！',
    requiredFamilyId: 'avocado',
    preferredBase: 'milk' as const,
    targetTexture: 'velvety' as const,
    rewardCoins: 40,
  };
  const sim = simulateMix(atlas, {
    fruits: [{ id: 'AV-01_hass', parts: 2 }],
    base: 'milk',
    ice: 25,
    blend: 70,
  });
  const res = evaluateOrder(
    order,
    sim,
    { rinseScore: 98, sliceScore: 100, pourScore: 95, blendScore: 96 },
    atlas,
    2,
  );
  assert.equal(res.rank, 'S');
  assert.ok(res.totalScore >= 95);
  assert.ok(res.coins > order.rewardCoins);
});

test('evaluateOrder gives low score when wrong fruit and poor precision are served', () => {
  const order = {
    id: 'test-2',
    customerEn: 'Leo',
    customerZh: '里奥',
    titleEn: 'Strawberry Craving',
    titleZh: '草莓点单',
    promptEn: 'Chunky strawberry oat shake!',
    promptZh: '带果粒草莓燕麦奶昔！',
    requiredFamilyId: 'strawberry',
    preferredBase: 'oat' as const,
    targetTexture: 'chunky' as const,
    rewardCoins: 40,
  };
  const sim = simulateMix(atlas, {
    fruits: [{ id: 'DU-01_kan_yao', parts: 2 }],
    base: 'ice',
    ice: 10,
    blend: 95,
  });
  const res = evaluateOrder(
    order,
    sim,
    { rinseScore: 40, sliceScore: 50, pourScore: 30, blendScore: 25 },
    atlas,
    0,
  );
  assert.equal(res.rank, 'C');
  assert.ok(res.totalScore < 40);
});
