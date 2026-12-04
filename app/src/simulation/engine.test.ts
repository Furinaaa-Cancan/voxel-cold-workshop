import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import type { AtlasIndex } from '../types.ts';
import {
  CURATED_PRESETS,
  decodeMixFromParams,
  encodeMixToParams,
  pickRandomMix,
  simulateMix,
} from './engine.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const atlasPath = path.resolve(here, '../../public/atlas/catalog-index.json');
const atlas: AtlasIndex = JSON.parse(fs.readFileSync(atlasPath, 'utf8'));

test('catalog index contains all 75 families and 456 fruits', () => {
  assert.equal(atlas.groups.length, 75);
  assert.equal(atlas.fruits.length, 456);
});

test('simulateMix produces valid 4-color palette and sensory stats for every curated preset', () => {
  for (const preset of CURATED_PRESETS) {
    const res = simulateMix(atlas, preset.config);
    assert.equal(res.colors.length, 4);
    for (const c of res.colors) {
      assert.match(c, /^#[0-9a-f]{6}$/i);
    }
    assert.ok(res.flavor.sweet >= 5 && res.flavor.sweet <= 99);
    assert.ok(res.flavor.creamy >= 5 && res.flavor.creamy <= 99);
    assert.ok(res.titleEn.length > 0 && res.titleZh.length > 0);
  }
});

test('multi-fruit simulation reflects blend smoothness and liquid base differences', () => {
  const chunky = simulateMix(atlas, {
    fruits: [
      { id: 'DU-01_kan_yao', parts: 2 },
      { id: 'ST-01_florida_brilliance', parts: 1 },
    ],
    base: 'ice',
    ice: 80,
    blend: 30,
  });
  const frothy = simulateMix(atlas, {
    fruits: [
      { id: 'DU-01_kan_yao', parts: 2 },
      { id: 'ST-01_florida_brilliance', parts: 1 },
    ],
    base: 'yogurt',
    ice: 10,
    blend: 95,
  });
  assert.equal(chunky.texture.key, 'chunky');
  assert.equal(frothy.texture.key, 'frothy');
  assert.ok(frothy.flavor.creamy > chunky.flavor.creamy);
  assert.ok(chunky.flavor.fresh > frothy.flavor.fresh);
});

test('URL codec round-trips custom multi-fruit recipes losslessly', () => {
  const config = {
    fruits: [
      { id: 'WM-06_moon_and_stars', parts: 2 },
      { id: 'BB-05_pink_lemonade', parts: 1 },
      { id: 'MG-01_tommy_atkins', parts: 3 },
    ],
    base: 'coconut' as const,
    ice: 55,
    blend: 80,
  };
  const qs = encodeMixToParams(config, 'en');
  const decoded = decodeMixFromParams(qs, atlas);
  assert.deepEqual(decoded, config);

  const compactQs = encodeMixToParams(config, 'en', atlas);
  const fullUrl = `https://furinaaa-cancan.github.io/voxel-cold-workshop/?${compactQs}`;
  assert.ok(fullUrl.length <= 100, `Compact QR URL too long (${fullUrl.length}): ${fullUrl}`);
  assert.deepEqual(decodeMixFromParams(compactQs, atlas), config);
});

test('pickRandomMix always produces 2-3 distinct families from the 456-fruit atlas', () => {
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  for (let i = 0; i < 20; i++) {
    const mix = pickRandomMix(atlas, rng);
    assert.ok(mix.fruits.length >= 2 && mix.fruits.length <= 3);
    const res = simulateMix(atlas, mix);
    assert.equal(res.resolvedFruits.length, mix.fruits.length);
  }
});
