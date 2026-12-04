import * as THREE from 'three';
import './style.css';

// Provide global THREE before initializing the voxel workbench engine
(window as unknown as { THREE: typeof THREE }).THREE = THREE;

import { loadAtlasIndex, searchFruits, thumbUrl } from './catalog/atlas.js';
import {
  BASE_LIST,
  CURATED_PRESETS,
  decodeMixFromParams,
  encodeMixToParams,
  pickRandomMix,
  simulateMix,
} from './simulation/engine.js';
import { WorkbenchSynth } from './audio/synth.js';
import { MilkshakeLabWorld } from './scene/labWorld.js';
import { detectLocale, STRINGS } from './i18n/translations.js';
import { easeC2, motorEnvelope } from './engine/motion.js';
import { OUTRO } from './engine/outro.js';
import type { AtlasIndex, BaseLiquidId, Locale, MixConfig, ShelfCup, SimulationResult } from './types.js';

const READY_TIME = 35.9;
const QR_END_TIME = OUTRO.end;
const BLEND_TIME = {
  arriving: 13.1,
  open: 14.3,
  loaded: 19.95,
  sealed: 21.05,
  blending: 23.6,
  stopped: 24.3,
  poured: 32.1,
} as const;

type ManualPhase = 'idle' | 'arriving' | 'open' | 'loaded' | 'sealed' | 'blending' | 'stopped' | 'poured';

interface StepDef {
  start: number;
  view: number;
  key: keyof typeof STRINGS.en.steps;
  station: number;
}

const STEPS: StepDef[] = [
  { start: 0, view: 0, key: 'whole', station: 0 },
  { start: 1.4, view: 2.35, key: 'wash', station: 0 },
  { start: 4.2, view: 6.4, key: 'cut', station: 0 },
  { start: 9.5, view: 11.4, key: 'dice', station: 0 },
  { start: 13.1, view: 17.8, key: 'load', station: 1 },
  { start: 20.0, view: 22.1, key: 'blend', station: 1 },
  { start: 24.2, view: 28.5, key: 'pour', station: 3 },
  { start: 33.8, view: 35.9, key: 'serve', station: 3 },
];

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

async function boot(): Promise<void> {
  const atlas: AtlasIndex = await loadAtlasIndex();
  const familyMap = new Map(atlas.groups.map((g) => [g.id, g]));

  let locale: Locale = detectLocale();
  let activeTab: 'lab' | 'presets' = 'lab';
  let searchQuery = '';
  let selectedFamily = 'all';

  // Restore shared recipe from URL query params if present; otherwise load signature avocado mix
  const decoded = decodeMixFromParams(window.location.search, atlas);
  let config: MixConfig = decoded ?? structuredClone(CURATED_PRESETS[0].config);
  let sim: SimulationResult = simulateMix(atlas, config);
  const shelf: ShelfCup[] = [];

  const synth = new WorkbenchSynth();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const state = {
    t: 0,
    running: false,
    speed: 1 as 0.5 | 1 | 2,
    motion: !reducedMotion,
    lowQuality: false,
    orbit: 0,
    targetOrbit: 0,
    revealing: false,
    counted: false,
    manual: false,
    manualPhase: 'idle' as ManualPhase,
  };

  let endAt = READY_TIME;
  let manualTarget: number | null = null;
  let manualNext: ManualPhase | null = null;
  let manualHoldActive = false;
  let manualHoldClock = 0;
  let manualStopping = false;
  let lastStep = -1;
  let lastUI = 0;
  let lastTime = performance.now();
  let dirty = true;
  let toastTimer: number | undefined;

  const glbBadge = el('glb-badge');
  const stageHost = el('stage');
  const world = new MilkshakeLabWorld(stageHost, (loading) => {
    glbBadge.hidden = !loading;
    if (!loading) dirty = true;
  });

  function S() {
    return STRINGS[locale];
  }

  function showToast(msg: string): void {
    const t = el('toast');
    t.textContent = msg;
    t.classList.add('visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => t.classList.remove('visible'), 2500);
  }

  function buildShareUrl(): string {
    const qs = encodeMixToParams(config, locale);
    const l = window.location;
    if (/^https?:$/.test(l.protocol) && !/^(localhost|127\.|0\.0\.0\.0)/.test(l.hostname)) {
      return `${l.origin}${l.pathname}?${qs}`;
    }
    return `https://furinaaa-cancan.github.io/voxel-cold-workshop/?${qs}`;
  }

  function syncUrlSilently(): void {
    const qs = encodeMixToParams(config, locale);
    const next = `${window.location.pathname}?${qs}`;
    window.history.replaceState(null, '', next);
  }

  function applySimulation(resetClock = true): void {
    sim = simulateMix(atlas, config);
    const shareUrl = buildShareUrl();
    world.setSimulation(sim, shareUrl);
    if (resetClock) {
      exitManual();
      state.t = 0;
      state.running = false;
      state.revealing = false;
      state.counted = false;
      endAt = READY_TIME;
      el('qr-panel').hidden = true;
    }
    syncUrlSilently();
    renderBasket();
    renderControls();
    renderFlavorCard();
    renderCultivarPills();
    renderFruitGrid();
    syncHeaderAndStep(true);
    dirty = true;
  }

  function applyLocale(): void {
    const s = S();
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
    document.title = locale === 'zh' ? '体素冷饮工坊 · 456 款水果奶昔 3D 仿真实验室' : 'Voxel Cold Workshop · 456-Fruit Milkshake Lab';
    el('brand-title').textContent = s.brandTitle;
    el('brand-sub').textContent = s.brandSub;
    el('tab-lab').textContent = s.tabLab;
    el('tab-presets').textContent = s.tabPresets;
    el('basket-title').textContent = s.mixBasketTitle;
    el('basket-sub').textContent = s.mixBasketSub;
    el('random-mix-label').textContent = s.randomMix;
    el('base-label').textContent = s.baseLiquidLabel;
    el('ice-label').textContent = s.iceLabel;
    el('blend-label').textContent = s.blendLabel;
    el<HTMLInputElement>('fruit-search').placeholder = s.searchPlaceholder;
    el('manual-btn-label').textContent = s.manualBlender;
    el('preview-btn').textContent = s.jumpFinished;
    el('snapshot-label').textContent = s.screenshot;
    el('reset-label').textContent = s.reset;
    el('motion-label').textContent = s.motionLabel;
    el('sound-label').textContent = s.soundLabel;
    el('quality-label').textContent = s.qualityLabel;
    el('drag-hint').textContent = s.dragHint;
    el('glb-badge').textContent = s.loadingGlb;
    el('flavor-title').textContent = s.flavorTitle;
    el('shelf-title').textContent = s.shelfTitle;
    el('share-label').textContent = s.shareRecipe;
    el('disclaimer').textContent = s.disclaimer;
    el('qr-panel-title').textContent = s.qrPanelTitle;
    el('qr-panel-note').textContent = s.qrPanelNote;
    el('qr-close').textContent = s.qrBack;
    el('copy-url-btn').textContent = s.copyLink;
    el('save-qr-btn').textContent = s.saveQr;
    el('manual-title').textContent = s.manualPanelTitle;
    el('blend-exit').textContent = s.manualExit;
    el('blend-continue').textContent = s.manualContinue;
    el('ms-open').textContent = s.manualStepOpen;
    el('ms-load').textContent = s.manualStepLoad;
    el('ms-close').textContent = s.manualStepClose;
    el('ms-start').textContent = s.manualStepStart;
    el('ms-stop').textContent = s.manualStepStop;
    el('ms-pour').textContent = s.manualStepPour;

    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((node) => {
      const k = node.dataset.i18n as keyof typeof s;
      if (typeof s[k] === 'string') node.textContent = s[k] as string;
    });

    el('lang-toggle').textContent = locale === 'zh' ? 'EN' : '中文';
    renderFamilyPills();
    renderPresets();
    renderBasket();
    renderControls();
    renderFlavorCard();
    renderShelf();
    renderFruitGrid();
    renderCultivarPills();
    syncHeaderAndStep(true);
    syncSettingsUI();
  }

  function renderBasket(): void {
    const wrap = el('basket-list');
    wrap.innerHTML = sim.resolvedFruits
      .map(
        ({ entry, family, parts }) => `
      <div class="basket-item">
        <img class="basket-thumb" src="${thumbUrl(entry.id)}" alt="${entry.name}" loading="lazy" />
        <div class="basket-info">
          <span class="basket-name">${locale === 'zh' ? family.zh : family.en} · ${entry.name}</span>
          <span class="basket-meta">${entry.id.split('_')[0]} · ${family.scientific}</span>
        </div>
        <div class="ratio-controls">
          <button class="ratio-btn" type="button" data-ratio-dec="${entry.id}" aria-label="Decrease">−</button>
          <span class="ratio-val">${parts}×</span>
          <button class="ratio-btn" type="button" data-ratio-inc="${entry.id}" aria-label="Increase">+</button>
          ${
            config.fruits.length > 1
              ? `<button class="remove-btn" type="button" data-remove="${entry.id}" aria-label="Remove">×</button>`
              : ''
          }
        </div>
      </div>`,
      )
      .join('');

    wrap.querySelectorAll<HTMLButtonElement>('[data-ratio-dec]').forEach((b) => {
      b.addEventListener('click', () => adjustRatio(b.dataset.ratioDec!, -1));
    });
    wrap.querySelectorAll<HTMLButtonElement>('[data-ratio-inc]').forEach((b) => {
      b.addEventListener('click', () => adjustRatio(b.dataset.ratioInc!, 1));
    });
    wrap.querySelectorAll<HTMLButtonElement>('[data-remove]').forEach((b) => {
      b.addEventListener('click', () => removeFruit(b.dataset.remove!));
    });
  }

  function renderControls(): void {
    const baseWrap = el('base-pills');
    baseWrap.innerHTML = BASE_LIST.map(
      (b) => `
      <button type="button" class="base-pill${b.id === config.base ? ' active' : ''}" data-base="${b.id}">
        <span class="base-swatch" style="background:${b.color}"></span>
        ${locale === 'zh' ? b.zh : b.en}
      </button>`,
    ).join('');

    baseWrap.querySelectorAll<HTMLButtonElement>('[data-base]').forEach((btn) => {
      btn.addEventListener('click', () => {
        config = { ...config, base: btn.dataset.base as BaseLiquidId };
        applySimulation(false);
      });
    });

    el<HTMLInputElement>('ice-slider').value = String(config.ice);
    el('ice-val').textContent = `${config.ice}%`;
    el<HTMLInputElement>('blend-slider').value = String(config.blend);
    el('blend-val').textContent = locale === 'zh' ? sim.texture.zh : sim.texture.en;
  }

  function renderFamilyPills(): void {
    const wrap = el('family-pills');
    const pills = [
      `<button type="button" class="family-pill${selectedFamily === 'all' ? ' active' : ''}" data-fam="all">${S().allFamilies}</button>`,
      ...atlas.groups.map(
        (g) =>
          `<button type="button" class="family-pill${selectedFamily === g.id ? ' active' : ''}" data-fam="${g.id}">${
            locale === 'zh' ? g.zh : g.en
          }</button>`,
      ),
    ];
    wrap.innerHTML = pills.join('');
    wrap.querySelectorAll<HTMLButtonElement>('[data-fam]').forEach((b) => {
      b.addEventListener('click', () => {
        selectedFamily = b.dataset.fam!;
        renderFamilyPills();
        renderFruitGrid();
      });
    });
  }

  function renderFruitGrid(): void {
    const matches = searchFruits(atlas, searchQuery, selectedFamily);
    el('atlas-count').textContent = S().showingCount(matches.length, atlas.count);
    const selectedIds = new Set(config.fruits.map((f) => f.id));
    // Cap initial visible slice at 120 when unfiltered for snappy scrolling; search/family shows all matches
    const visible = !searchQuery && selectedFamily === 'all' ? matches.slice(0, 96) : matches;

    const grid = el('fruit-grid');
    grid.innerHTML = visible
      .map((f) => {
        const fam = familyMap.get(f.family);
        const famLabel = fam ? (locale === 'zh' ? fam.zh : fam.en) : f.family;
        const isSelected = selectedIds.has(f.id);
        return `
        <button type="button" class="fruit-card${isSelected ? ' selected' : ''}" data-fruit="${f.id}" title="${f.note}">
          <img src="${thumbUrl(f.id)}" alt="${f.name}" loading="lazy" decoding="async" />
          <span class="fruit-card-title">${f.name}</span>
          <span class="fruit-card-sub">
            <span>${famLabel}</span>
            <span class="fruit-dot" style="background:${f.flesh[0]}"></span>
          </span>
        </button>`;
      })
      .join('');

    grid.querySelectorAll<HTMLButtonElement>('[data-fruit]').forEach((btn) => {
      btn.addEventListener('click', () => toggleFruit(btn.dataset.fruit!));
    });
  }

  function renderPresets(): void {
    const wrap = el('view-presets');
    wrap.innerHTML = CURATED_PRESETS.map((preset) => {
      const previewSim = simulateMix(atlas, preset.config);
      const grad = `linear-gradient(135deg, ${previewSim.colors[0]}, ${previewSim.colors[2]}, ${previewSim.colors[3]})`;
      return `
      <button type="button" class="preset-card" data-preset="${preset.id}">
        <span class="preset-swatch" style="background:${grad}"></span>
        <span class="preset-meta">
          <span class="preset-tag">${locale === 'zh' ? preset.tagZh : preset.tagEn}</span>
          <span class="preset-title">${locale === 'zh' ? preset.zh : preset.en}</span>
          <span class="preset-sub">${locale === 'zh' ? previewSim.subtitleZh : previewSim.subtitleEn}</span>
        </span>
      </button>`;
    }).join('');

    wrap.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = CURATED_PRESETS.find((p) => p.id === btn.dataset.preset);
        if (!preset) return;
        config = structuredClone(preset.config);
        applySimulation(true);
        showToast(S().presetLoadedToast(locale === 'zh' ? preset.zh : preset.en));
      });
    });
  }

  function renderCultivarPills(): void {
    el('cultivar-pill').innerHTML = sim.resolvedFruits
      .map(
        ({ entry, family }) => `
        <span class="cultivar-chip">
          <span class="fruit-dot" style="background:${entry.skin[0]}"></span>
          ${locale === 'zh' ? `${family.zh} · ${entry.name}` : `${entry.name} (${family.en})`}
        </span>`,
      )
      .join('');
  }

  function renderFlavorCard(): void {
    const s = S();
    el('swatch-strip').innerHTML = sim.colors.map((c) => `<i style="background:${c}" title="${c}"></i>`).join('');
    el('tasting-note').textContent = locale === 'zh' ? sim.tastingNoteZh : sim.tastingNoteEn;

    const stats: Array<[string, number, string]> = [
      [s.statSweet, sim.flavor.sweet, '#d97b6c'],
      [s.statTart, sim.flavor.tart, '#e5b24c'],
      [s.statCreamy, sim.flavor.creamy, '#7e9d76'],
      [s.statFresh, sim.flavor.fresh, '#5aa0a8'],
      [s.statExotic, sim.flavor.exotic, '#8c6aa8'],
    ];

    el('flavor-bars').innerHTML = stats
      .map(
        ([label, val, color]) => `
        <div class="flavor-stat">
          <div class="flavor-stat-head"><span>${label}</span><span>${val}</span></div>
          <div class="flavor-track"><div class="flavor-fill" style="width:${val}%;background:${color}"></div></div>
        </div>`,
      )
      .join('');
  }

  function renderShelf(): void {
    el('shelf-count').textContent = `${shelf.length} / 4`;
    const list = el('shelf-list');
    if (shelf.length === 0) {
      list.innerHTML = `<p class="muted" style="font-size:12px">${S().shelfEmpty}</p>`;
      return;
    }
    list.innerHTML = shelf
      .slice()
      .reverse()
      .map(
        (cup, idx) => `
        <button type="button" class="shelf-item" data-shelf-idx="${shelf.length - 1 - idx}">
          <span class="shelf-dot" style="background:${cup.colors[1]}"></span>
          <span class="shelf-name">${locale === 'zh' ? cup.titleZh : cup.titleEn}</span>
        </button>`,
      )
      .join('');

    list.querySelectorAll<HTMLButtonElement>('[data-shelf-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cup = shelf[Number(btn.dataset.shelfIdx)];
        if (!cup) return;
        config = structuredClone(cup.config);
        applySimulation(true);
      });
    });
  }

  function toggleFruit(fruitId: string): void {
    const existing = config.fruits.find((f) => f.id === fruitId);
    const entry = atlas.fruits.find((f) => f.id === fruitId);
    if (!entry) return;
    if (existing) {
      if (config.fruits.length === 1) return;
      removeFruit(fruitId);
      return;
    }
    if (config.fruits.length >= 3) {
      showToast(S().maxToast);
      return;
    }
    config = { ...config, fruits: [...config.fruits, { id: fruitId, parts: 1 }] };
    applySimulation(true);
    showToast(S().addedToast(entry.name));
  }

  function removeFruit(fruitId: string): void {
    if (config.fruits.length <= 1) return;
    const entry = atlas.fruits.find((f) => f.id === fruitId);
    config = { ...config, fruits: config.fruits.filter((f) => f.id !== fruitId) };
    applySimulation(true);
    if (entry) showToast(S().removedToast(entry.name));
  }

  function adjustRatio(fruitId: string, delta: number): void {
    config = {
      ...config,
      fruits: config.fruits.map((f) =>
        f.id === fruitId ? { ...f, parts: Math.max(1, Math.min(3, f.parts + delta)) } : f,
      ),
    };
    applySimulation(false);
  }

  function buildStepDots(): void {
    el('step-dots').innerHTML = STEPS.map(
      (st, idx) => `<button type="button" class="step-dot" data-step="${idx}" title="${S().steps[st.key][0]}"></button>`,
    ).join('');
    document.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => {
      b.addEventListener('click', () => seek(STEPS[Number(b.dataset.step)].view));
    });
  }

  function manualBlendGain(): number {
    if (!manualHoldActive) return 0;
    if (!manualStopping) return 1;
    const p = Math.max(0, Math.min(1, (state.t - BLEND_TIME.blending) / (BLEND_TIME.stopped - BLEND_TIME.blending)));
    return 1 - easeC2(p);
  }

  function syncManualUI(): void {
    el('blend-panel').hidden = !state.manual;
    const seq: ManualPhase[] = ['arriving', 'open', 'loaded', 'sealed', 'blending', 'stopped', 'poured'];
    const order: Array<[string, ManualPhase]> = [
      ['blend-open', 'arriving'],
      ['blend-load', 'open'],
      ['blend-close', 'loaded'],
      ['blend-start', 'sealed'],
      ['blend-stop', 'blending'],
      ['blend-pour', 'stopped'],
    ];
    order.forEach(([id, phaseKey], idx) => {
      const btn = el<HTMLButtonElement>(id);
      btn.disabled = !state.manual || state.running || state.manualPhase !== phaseKey;
      btn.classList.toggle('done', state.manual && seq.indexOf(state.manualPhase) > idx);
    });
    el('blend-continue').hidden = !state.manual || state.manualPhase !== 'poured';
  }

  function exitManual(): void {
    state.manual = false;
    state.manualPhase = 'idle';
    manualTarget = null;
    manualNext = null;
    manualHoldActive = false;
    manualStopping = false;
    world.setManualBlendMotor(null);
    syncManualUI();
  }

  function enterManualBlender(): void {
    state.manual = true;
    state.manualPhase = 'arriving';
    state.revealing = false;
    state.running = false;
    endAt = READY_TIME;
    state.t = BLEND_TIME.arriving;
    el('qr-panel').hidden = true;
    syncManualUI();
    syncHeaderAndStep(true);
    dirty = true;
  }

  function runManualStep(target: number, next: ManualPhase): void {
    if (!state.manual || state.running) return;
    if (next === 'blending') {
      manualHoldActive = true;
      manualHoldClock = 0;
      manualStopping = false;
      state.running = false;
      state.manualPhase = 'blending';
      syncManualUI();
      dirty = true;
      return;
    }
    if (next === 'stopped') {
      manualStopping = true;
      state.t = BLEND_TIME.blending;
    }
    manualTarget = target;
    manualNext = next;
    state.running = true;
    syncManualUI();
  }

  function syncHeaderAndStep(force = false): void {
    const s = S();
    el('recipe-title').textContent = locale === 'zh' ? sim.titleZh : sim.titleEn;
    el('recipe-sub').textContent = locale === 'zh' ? sim.subtitleZh : sim.subtitleEn;
    el('texture-badge').textContent = locale === 'zh' ? sim.texture.zh : sim.texture.en;

    const t = Math.min(state.t, READY_TIME);
    let idx = 0;
    for (let i = 0; i < STEPS.length; i++) {
      if (t >= STEPS[i].start) idx = i;
    }
    if (force || idx !== lastStep) {
      lastStep = idx;
      const st = STEPS[idx];
      const [name, note] = s.steps[st.key];
      el('step-num').textContent = String(idx + 1).padStart(2, '0');
      el('step-name').textContent = name;
      el('step-note').textContent = note;
      document.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b, i) => {
        b.classList.toggle('done', i < idx);
        b.classList.toggle('now', i === idx);
      });
      document.querySelectorAll<HTMLButtonElement>('[data-station]').forEach((b) => {
        b.classList.toggle('on', Number(b.dataset.station) === st.station);
      });
    }

    const done = state.t >= READY_TIME - 0.05 && !state.revealing;
    el('open-status').textContent = state.running ? s.statusRunning : done ? s.statusDone : s.statusReady;
    el('play-label').textContent = state.running
      ? s.playPause
      : done
        ? s.playAgain
        : state.t > 0.1
          ? s.playResume
          : s.playStart;
    el('qr-label').textContent = state.revealing ? s.qrBack : s.qrMorph;
    el<HTMLButtonElement>('manual-btn').disabled = state.revealing;
    el<HTMLInputElement>('timeline').value = String(t.toFixed(2));
    el('clock').textContent = `${String(Math.floor(t)).padStart(2, '0')} / 36s`;

    if (done && !state.counted) {
      state.counted = true;
      shelf.push({
        id: `${Date.now()}`,
        titleEn: sim.titleEn,
        titleZh: sim.titleZh,
        colors: [...sim.colors],
        accent: sim.accent,
        garnishColor: sim.garnishColor,
        config: structuredClone(config),
      });
      if (shelf.length > 4) shelf.shift();
      world.setCustomShelf(shelf);
      renderShelf();
    }
  }

  function syncSettingsUI(): void {
    const s = S();
    el('speed-btn').textContent = state.speed === 0.5 ? s.speedSlow : state.speed === 2 ? s.speedFast : s.speedNormal;
    el('motion-btn').classList.toggle('active', state.motion);
    el('motion-val').textContent = state.motion ? s.on : s.off;
    el('sound-btn').classList.toggle('active', synth.isEnabled());
    el('sound-val').textContent = synth.isEnabled() ? s.on : s.off;
    el('quality-btn').classList.toggle('active', !state.lowQuality);
    el('quality-val').textContent = state.lowQuality ? s.qualityLite : s.qualityStd;
  }

  function seek(t: number): void {
    exitManual();
    state.revealing = false;
    endAt = READY_TIME;
    state.t = Math.max(0, Math.min(READY_TIME, t));
    state.running = false;
    el('qr-panel').hidden = true;
    syncHeaderAndStep(true);
    dirty = true;
  }

  function togglePlay(): void {
    if (state.manual) exitManual();
    if (state.revealing) {
      seek(READY_TIME);
      return;
    }
    if (state.t >= READY_TIME - 0.05) {
      state.t = 0;
      state.counted = false;
    }
    endAt = READY_TIME;
    state.running = !state.running;
    syncHeaderAndStep(true);
    dirty = true;
  }

  function toggleQrMorph(): void {
    if (state.revealing) {
      seek(READY_TIME);
      return;
    }
    exitManual();
    const shareUrl = buildShareUrl();
    world.setUrl(shareUrl);
    el<HTMLInputElement>('share-url-input').value = shareUrl;
    el('qr-panel').hidden = false;
    state.revealing = true;
    state.t = Math.max(state.t, READY_TIME);
    endAt = QR_END_TIME;
    state.running = true;
    syncHeaderAndStep(true);
    dirty = true;
  }

  function copyShareLink(): void {
    const url = buildShareUrl();
    void navigator.clipboard?.writeText(url).catch(() => {});
    showToast(S().copiedToast);
  }

  // Bind UI Events
  el('tab-lab').addEventListener('click', () => {
    activeTab = 'lab';
    el('tab-lab').classList.add('active');
    el('tab-presets').classList.remove('active');
    el('view-lab').hidden = false;
    el('view-presets').hidden = true;
  });

  el('tab-presets').addEventListener('click', () => {
    activeTab = 'presets';
    el('tab-presets').classList.add('active');
    el('tab-lab').classList.remove('active');
    el('view-lab').hidden = true;
    el('view-presets').hidden = false;
  });

  el('random-mix').addEventListener('click', () => {
    config = pickRandomMix(atlas);
    applySimulation(true);
    showToast(S().randomToast);
  });

  el<HTMLInputElement>('fruit-search').addEventListener('input', (ev) => {
    searchQuery = (ev.target as HTMLInputElement).value;
    renderFruitGrid();
  });

  el<HTMLInputElement>('ice-slider').addEventListener('input', (ev) => {
    config = { ...config, ice: Number((ev.target as HTMLInputElement).value) };
    applySimulation(false);
  });

  el<HTMLInputElement>('blend-slider').addEventListener('input', (ev) => {
    config = { ...config, blend: Number((ev.target as HTMLInputElement).value) };
    applySimulation(false);
  });

  el('lang-toggle').addEventListener('click', () => {
    locale = locale === 'zh' ? 'en' : 'zh';
    try {
      window.localStorage?.setItem('vcw-lang', locale);
    } catch {}
    syncUrlSilently();
    applyLocale();
  });

  el('play-btn').addEventListener('click', togglePlay);
  el('preview-btn').addEventListener('click', () => seek(READY_TIME));
  el('reset-btn').addEventListener('click', () => seek(0));
  el('qr-btn').addEventListener('click', toggleQrMorph);
  el('qr-close').addEventListener('click', () => seek(READY_TIME));
  el('share-btn').addEventListener('click', copyShareLink);
  el('copy-url-btn').addEventListener('click', copyShareLink);

  el('save-qr-btn').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = world.exportQrPng(locale === 'zh' ? sim.titleZh : sim.titleEn);
    a.download = `voxel-recipe-qr.png`;
    a.click();
  });

  el('snapshot-btn').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = world.capturePng(state.t, performance.now() * 0.001, state.orbit);
    a.download = `voxel-milkshake-${Date.now()}.png`;
    a.click();
    showToast(S().screenshotSaved);
  });

  el<HTMLInputElement>('timeline').addEventListener('input', (ev) => {
    seek(Number((ev.target as HTMLInputElement).value));
  });

  document.querySelectorAll<HTMLButtonElement>('[data-station]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const station = Number(btn.dataset.station);
      const first = STEPS.find((st) => st.station === station);
      if (first) seek(first.view);
    });
  });

  el('manual-btn').addEventListener('click', enterManualBlender);
  el('blend-exit').addEventListener('click', exitManual);
  el('blend-open').addEventListener('click', () => runManualStep(BLEND_TIME.open, 'open'));
  el('blend-load').addEventListener('click', () => runManualStep(BLEND_TIME.loaded, 'loaded'));
  el('blend-close').addEventListener('click', () => runManualStep(BLEND_TIME.sealed, 'sealed'));
  el('blend-start').addEventListener('click', () => runManualStep(BLEND_TIME.blending, 'blending'));
  el('blend-stop').addEventListener('click', () => runManualStep(BLEND_TIME.stopped, 'stopped'));
  el('blend-pour').addEventListener('click', () => runManualStep(BLEND_TIME.poured, 'poured'));
  el('blend-continue').addEventListener('click', () => {
    exitManual();
    state.running = true;
    endAt = READY_TIME;
    syncHeaderAndStep(true);
  });

  el('speed-btn').addEventListener('click', () => {
    state.speed = state.speed === 1 ? 2 : state.speed === 2 ? 0.5 : 1;
    syncSettingsUI();
  });

  el('motion-btn').addEventListener('click', () => {
    state.motion = !state.motion;
    world.setMotion(state.motion);
    syncSettingsUI();
    dirty = true;
  });

  el('sound-btn').addEventListener('click', () => {
    synth.setEnabled(!synth.isEnabled());
    syncSettingsUI();
  });

  el('quality-btn').addEventListener('click', () => {
    state.lowQuality = !state.lowQuality;
    world.setQuality(state.lowQuality);
    syncSettingsUI();
    dirty = true;
  });

  // 360-degree drag-to-orbit on stage
  let dragging = false;
  let startX = 0;
  let startOrbit = 0;
  stageHost.addEventListener('pointerdown', (e) => {
    dragging = true;
    startX = e.clientX;
    startOrbit = state.targetOrbit;
    stageHost.setPointerCapture(e.pointerId);
  });
  stageHost.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    state.targetOrbit = startOrbit + (e.clientX - startX) * 0.009;
    dirty = true;
  });
  const stopDrag = () => {
    dragging = false;
  };
  stageHost.addEventListener('pointerup', stopDrag);
  stageHost.addEventListener('pointercancel', stopDrag);

  window.addEventListener('resize', () => {
    world.resize();
    dirty = true;
  });

  // Initial setup
  world.setMotion(state.motion);
  buildStepDots();
  applySimulation(true);
  applyLocale();
  el('loading').hidden = true;

  // Main render loop
  function frame(now: number): void {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (manualHoldActive) {
      manualHoldClock += dt;
      world.setManualBlendMotor(manualHoldClock, manualBlendGain());
      dirty = true;
    } else {
      world.setManualBlendMotor(null);
    }

    if (state.running) {
      state.t += dt * state.speed;
      if (manualTarget !== null && state.t >= manualTarget) {
        state.t = manualTarget;
        state.running = false;
        if (manualNext) state.manualPhase = manualNext;
        if (manualNext === 'stopped') {
          manualHoldActive = false;
          manualStopping = false;
        }
        manualTarget = null;
        manualNext = null;
        syncManualUI();
      } else if (state.t >= endAt) {
        state.t = endAt;
        state.running = false;
      }
      dirty = true;
    }

    const orbitDiff = state.targetOrbit - state.orbit;
    if (Math.abs(orbitDiff) > 0.0005) {
      state.orbit += orbitDiff * Math.min(1, dt * 10);
      dirty = true;
    }

    const motor = manualHoldActive ? manualBlendGain() : motorEnvelope(state.t);
    synth.update(state.t, state.running || manualHoldActive, motor, config.blend);

    if (dirty || state.running || state.t < 6.8) {
      world.render(state.t, now * 0.001, state.orbit);
      dirty = false;
    }

    if (now - lastUI > 90) {
      lastUI = now;
      syncHeaderAndStep(false);
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  const loading = document.getElementById('loading');
  if (loading) loading.textContent = `Error: ${err instanceof Error ? err.message : String(err)}`;
});
