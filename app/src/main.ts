import './engine/threeGlobal.js';
import './style.css';

import { loadAtlasIndex, searchFruits, thumbUrl } from './catalog/atlas.js';
import {
  BASE_LIST,
  CURATED_PRESETS,
  decodeMixFromParams,
  encodeMixToParams,
  pickRandomMix,
  simulateMix,
} from './simulation/engine.js';
import {
  evaluateOrder,
  formatRequirementBadges,
  generateOrder,
  loadProgress,
  saveProgress,
  type CraftMetrics,
  type CustomerOrder,
  type ShopProgress,
} from './game/orders.js';
import { WorkbenchSynth } from './audio/synth.js';
import { MilkshakeLabWorld } from './scene/labWorld.js';
import { detectLocale, STRINGS } from './i18n/translations.js';
import { motorEnvelope } from './engine/motion.js';
import { OUTRO } from './engine/outro.js';
import type { AtlasIndex, BaseLiquidId, Locale, MixConfig, ShelfCup, SimulationResult } from './types.js';

const READY_TIME = 35.9;
const QR_END_TIME = OUTRO.end;

type GameMode = 'shop' | 'sandbox';
type CraftPhase = 'idle' | 'rinse' | 'slice' | 'pour' | 'blend' | 'serving';

interface StepDef {
  start: number;
  view: number;
  key: keyof typeof STRINGS.en.steps;
}

const STEPS: StepDef[] = [
  { start: 0, view: 0, key: 'whole' },
  { start: 1.4, view: 2.35, key: 'wash' },
  { start: 4.2, view: 6.4, key: 'cut' },
  { start: 9.5, view: 11.4, key: 'dice' },
  { start: 13.1, view: 17.8, key: 'load' },
  { start: 20.0, view: 22.1, key: 'blend' },
  { start: 24.2, view: 28.5, key: 'pour' },
  { start: 33.8, view: 35.9, key: 'serve' },
];

const PLAY_ICON = {
  play: '<svg class="icon" viewBox="0 0 16 16"><path d="M5.2 3.3v9.4L12.6 8z" fill="currentColor" stroke="none"/></svg>',
  pause: '<svg class="icon" viewBox="0 0 16 16"><path d="M5.6 3.6v8.8M10.4 3.6v8.8"/></svg>',
  restart: '<svg class="icon" viewBox="0 0 16 16"><path d="M12.9 6.6A5.1 5.1 0 1 0 13.1 9.2"/><path d="M13.2 3.2v3.4H9.8"/></svg>',
};

function el<T extends Element = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as unknown as T;
}

function setRangeFill(input: HTMLInputElement): void {
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const val = Number(input.value || 0);
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--progress', `${pct.toFixed(1)}%`);
}

function zoneScore(value: number, lo: number, hi: number): number {
  if (value >= lo && value <= hi) {
    const center = (lo + hi) / 2;
    const dist = Math.abs(value - center) / ((hi - lo) / 2);
    return Math.round(100 - dist * 8);
  }
  const miss = value < lo ? lo - value : value - hi;
  return Math.max(25, Math.round(92 - miss * 1.9));
}

async function boot(): Promise<void> {
  const atlas: AtlasIndex = await loadAtlasIndex();
  const familyMap = new Map(atlas.groups.map((g) => [g.id, g]));

  let locale: Locale = detectLocale();
  let gameMode: GameMode = 'shop';
  let searchQuery = '';
  let selectedFamily = 'all';

  const decoded = decodeMixFromParams(window.location.search, atlas);
  let config: MixConfig = decoded ?? structuredClone(CURATED_PRESETS[0].config);
  if (decoded) gameMode = 'sandbox';
  let sim: SimulationResult = simulateMix(atlas, config);
  const shelf: ShelfCup[] = [];

  // Persistent Shop Progress & Active Order
  const progress: ShopProgress = loadProgress();
  let orderCounter = progress.served + 1;
  let currentOrder: CustomerOrder = generateOrder(atlas, orderCounter);

  const synth = new WorkbenchSynth();
  // Enable procedural sound on first user gesture for tactile feedback!
  let soundWanted = true;
  const unlockAudio = () => {
    if (soundWanted && !synth.isEnabled()) synth.setEnabled(true);
  };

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
  };

  // Hands-on interactive crafting state
  const craft = {
    phase: 'idle' as CraftPhase,
    holding: false,
    meter: 0, // 0..100 for rinse / pour / blend
    slices: 0, // 0..3 for slice phase
    sliceTargetTime: 4.5,
    blendClock: 0,
    metrics: { rinseScore: 90, sliceScore: 100, pourScore: 90, blendScore: 90 } as CraftMetrics,
    autoTransitionAt: 0,
  };

  let endAt = READY_TIME;
  let lastStep = -1;
  let lastUI = 0;
  let lastTime = performance.now();
  let dirty = true;
  let toastTimer: number | undefined;
  let judgeTimer: number | undefined;

  const glbBadge = el('glb-badge');
  const stageHost = el('stage');
  const slashLayer = el<SVGSVGElement>('slash-layer');
  const timelineInput = el<HTMLInputElement>('timeline');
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
    toastTimer = window.setTimeout(() => t.classList.remove('visible'), 2300);
  }

  function showJudge(text: string, perfect: boolean): void {
    const pop = el('judge-pop');
    pop.textContent = text;
    pop.classList.add('show');
    synth.playJudge(perfect);
    window.clearTimeout(judgeTimer);
    judgeTimer = window.setTimeout(() => pop.classList.remove('show'), 950);
  }

  function buildShareUrl(): string {
    const qs = encodeMixToParams(config, locale, atlas);
    const l = window.location;
    if (/^https?:$/.test(l.protocol) && !/^(localhost|127\.|0\.0\.0\.0)/.test(l.hostname)) {
      return `${l.origin}${l.pathname}?${qs}`;
    }
    return `https://furinaaa-cancan.github.io/voxel-cold-workshop/?${qs}`;
  }

  function syncUrlSilently(): void {
    const qs = encodeMixToParams(config, locale, atlas);
    window.history.replaceState(null, '', `${window.location.pathname}?${qs}`);
  }

  function applySimulation(resetClock = true): void {
    sim = simulateMix(atlas, config);
    world.setSimulation(sim, buildShareUrl());
    if (resetClock) {
      abortCraft(false);
      state.t = 0;
      state.running = false;
      state.revealing = false;
      state.counted = false;
      endAt = READY_TIME;
      el('qr-panel').hidden = true;
      el('receipt-panel').hidden = true;
    }
    syncUrlSilently();
    renderBasket();
    renderControls();
    renderFlavorCard();
    renderCultivarPills();
    renderOrderTicket();
    renderFruitGrid();
    syncHeaderAndStep(true);
    dirty = true;
  }

  function renderShopStats(): void {
    el('shop-stats').hidden = gameMode !== 'shop';
    el('stat-coins').textContent = String(progress.coins);
    el('stat-streak').textContent = String(progress.streak);
    el('stat-codex').textContent = `${progress.unlockedFamilies.length}/${atlas.groups.length}`;
  }

  function renderOrderTicket(): void {
    const ticket = el('order-ticket');
    ticket.hidden = gameMode !== 'shop';
    if (gameMode !== 'shop') return;

    const cust = locale === 'zh' ? currentOrder.customerZh : currentOrder.customerEn;
    el('order-meta').textContent = `ORDER #${String(orderCounter).padStart(2, '0')} · ${cust}`;
    el('skip-order').textContent = locale === 'zh' ? '换一单' : 'Skip';
    el('order-prompt').textContent = locale === 'zh' ? currentOrder.promptZh : currentOrder.promptEn;

    const badges = formatRequirementBadges(currentOrder, atlas, locale);
    const checkStates: boolean[] = [];
    if (currentOrder.requiredFamilyId) {
      checkStates.push(sim.resolvedFruits.some((f) => f.family.id === currentOrder.requiredFamilyId));
    }
    if (currentOrder.preferredBase) {
      checkStates.push(sim.base.id === currentOrder.preferredBase);
    }
    if (currentOrder.targetFlavor) {
      checkStates.push(sim.flavor[currentOrder.targetFlavor.key] >= currentOrder.targetFlavor.min);
    }
    checkStates.push(sim.texture.key === currentOrder.targetTexture);

    el('order-checks').innerHTML = badges
      .map((label, i) => `<span class="ticket-chip${checkStates[i] ? ' met' : ''}">${checkStates[i] ? '✓ ' : '○ '}${label}</span>`)
      .join('');
  }

  function applyLocale(): void {
    const s = S();
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
    document.title = locale === 'zh' ? '体素冷饮工坊 · 456 水果奶昔交互工坊' : 'Voxel Cold Workshop · Interactive 456-Fruit Lab';
    el('brand-title').textContent = s.brandTitle;
    el('brand-sub').textContent = s.brandSub;
    el('mode-shop').textContent = locale === 'zh' ? '营业接单' : 'Cafe Orders';
    el('mode-sandbox').textContent = locale === 'zh' ? '自由工坊' : 'Sandbox';
    el('lbl-coins').textContent = locale === 'zh' ? '金币' : 'COINS';
    el('lbl-streak').textContent = locale === 'zh' ? '连胜' : 'STREAK';
    el('lbl-codex').textContent = locale === 'zh' ? '图鉴' : 'CODEX';
    el('tab-lab').textContent = locale === 'zh' ? '水果图鉴' : 'Atlas';
    el('tab-presets').textContent = locale === 'zh' ? '精选配方' : 'Presets';
    el('tab-params').textContent = locale === 'zh' ? '基底风味' : 'Flavor';
    el('basket-title').textContent = locale === 'zh' ? '当前配比' : 'CURRENT MIX';
    el('random-mix-label').textContent = locale === 'zh' ? '随机' : 'Random';
    el('base-label').textContent = s.baseLiquidLabel;
    el('ice-label').textContent = s.iceLabel;
    el('blend-label').textContent = locale === 'zh' ? '目标细腻度' : 'Target Texture';
    el<HTMLInputElement>('fruit-search').placeholder = s.searchPlaceholder;
    el('auto-demo-label').textContent = locale === 'zh' ? '自动演示' : 'Auto Demo';
    el('snapshot-label').textContent = s.screenshot;
    el('share-label').textContent = s.shareRecipe;
    el('reset-label').textContent = s.reset;
    el('motion-label').textContent = s.motionLabel;
    el('sound-label').textContent = s.soundLabel;
    el('quality-label').textContent = s.qualityLabel;
    el('drag-hint').textContent = s.dragHint;
    el('glb-badge').textContent = s.loadingGlb;
    el('flavor-title').textContent = s.flavorTitle;
    el('shelf-title').textContent = s.shelfTitle;
    el('qr-panel-title').textContent = s.qrPanelTitle;
    el('qr-panel-note').textContent = s.qrPanelNote;
    el('qr-close').textContent = locale === 'zh' ? '返回 ×' : 'Back ×';
    el('copy-url-btn').textContent = locale === 'zh' ? '复制' : 'Copy';
    el('save-qr-btn').textContent = locale === 'zh' ? '保存' : 'Save';
    el('craft-abort').textContent = locale === 'zh' ? '取消' : 'Cancel';
    el('receipt-close').textContent = locale === 'zh' ? '关闭 ×' : 'Close ×';
    el('next-order-btn').textContent = locale === 'zh' ? '接下一单' : 'Next Order';
    el('receipt-qr-btn').textContent = locale === 'zh' ? '3D 配方码' : '3D QR';
    el('lang-toggle').textContent = locale === 'zh' ? 'EN' : '中文';

    renderShopStats();
    renderOrderTicket();
    renderFamilyPills();
    renderPresets();
    renderBasket();
    renderControls();
    renderFlavorCard();
    renderShelf();
    renderFruitGrid();
    renderCultivarPills();
    syncCraftHud();
    syncHeaderAndStep(true);
    syncSettingsUI();
  }

  function renderBasket(): void {
    el('swatch-strip').innerHTML = sim.colors.map((c) => `<i style="background:${c}" title="${c}"></i>`).join('');
    const wrap = el('basket-list');
    wrap.innerHTML = sim.resolvedFruits
      .map(
        ({ entry, family, parts }) => `
      <div class="basket-item">
        <img class="basket-thumb" src="${thumbUrl(entry.id)}" alt="${entry.name}" loading="lazy" />
        <div class="basket-info">
          <span class="basket-name">${locale === 'zh' ? family.zh : family.en} · ${entry.name}</span>
        </div>
        <div class="ratio-controls">
          <button class="ratio-btn" type="button" data-ratio-dec="${entry.id}">−</button>
          <span class="ratio-val">${parts}</span>
          <button class="ratio-btn" type="button" data-ratio-inc="${entry.id}">+</button>
          ${config.fruits.length > 1 ? `<button class="remove-btn" type="button" data-remove="${entry.id}">×</button>` : ''}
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

    // Quick inline liquid base selector right under active mix!
    const qBase = el('quick-base-row');
    qBase.innerHTML = BASE_LIST.map(
      (b) => `<button type="button" class="quick-base${b.id === config.base ? ' active' : ''}" data-qbase="${b.id}"><i style="background:${b.color}"></i>${locale === 'zh' ? b.zh : b.en}</button>`,
    ).join('');
    qBase.querySelectorAll<HTMLButtonElement>('[data-qbase]').forEach((b) => {
      b.addEventListener('click', () => {
        config = { ...config, base: b.dataset.qbase as BaseLiquidId };
        applySimulation(false);
      });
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

    const iceEl = el<HTMLInputElement>('ice-slider');
    iceEl.value = String(config.ice);
    setRangeFill(iceEl);
    el('ice-val').textContent = `${config.ice}%`;

    const blendEl = el<HTMLInputElement>('blend-slider');
    blendEl.value = String(config.blend);
    setRangeFill(blendEl);
    el('blend-val').textContent = locale === 'zh' ? sim.texture.zh : sim.texture.en;
  }

  function renderFamilyPills(): void {
    const wrap = el('family-pills');
    const reqFam = gameMode === 'shop' ? currentOrder.requiredFamilyId : undefined;
    // Bubble required family right after "All 75" so player finds it effortlessly!
    const sorted = [...atlas.groups].sort((a, b) => (a.id === reqFam ? -1 : b.id === reqFam ? 1 : 0));
    wrap.innerHTML = [
      `<button type="button" class="family-pill${selectedFamily === 'all' ? ' active' : ''}" data-fam="all">${S().allFamilies}</button>`,
      ...sorted.map((g) => {
        const isReq = g.id === reqFam;
        return `<button type="button" class="family-pill${selectedFamily === g.id ? ' active' : ''}${isReq ? ' needed' : ''}" data-fam="${g.id}">${
          locale === 'zh' ? g.zh : g.en
        }</button>`;
      }),
    ].join('');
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
    el('atlas-count').textContent = `${matches.length}`;
    const selectedIds = new Set(config.fruits.map((f) => f.id));
    const visible = !searchQuery && selectedFamily === 'all' ? matches.slice(0, 90) : matches;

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
      const grad = `linear-gradient(135deg, ${previewSim.colors[0]}, ${previewSim.colors[2]})`;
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
    const items = [
      ...sim.resolvedFruits.map(({ entry, family }) =>
        locale === 'zh' ? `${family.zh}（${entry.name}）` : entry.name,
      ),
      locale === 'zh' ? sim.base.zh : sim.base.en,
    ];
    el('cultivar-pill').innerHTML = items.map((label) => `<span>${label}</span>`).join('');
  }

  function renderFlavorCard(): void {
    const s = S();
    el('tasting-note').textContent = locale === 'zh' ? sim.tastingNoteZh : sim.tastingNoteEn;
    const stats: Array<[string, number]> = [
      [s.statSweet, sim.flavor.sweet],
      [s.statTart, sim.flavor.tart],
      [s.statCreamy, sim.flavor.creamy],
      [s.statFresh, sim.flavor.fresh],
      [s.statExotic, sim.flavor.exotic],
    ];
    el('flavor-bars').innerHTML = stats
      .map(
        ([label, val]) => `
        <div class="flavor-stat">
          <span>${label}</span>
          <div class="flavor-track"><div class="flavor-fill" style="width:${val}%"></div></div>
          <span>${val}</span>
        </div>`,
      )
      .join('');
  }

  function renderShelf(): void {
    el('shelf-count').textContent = `${shelf.length} / 4`;
    const list = el('shelf-list');
    if (shelf.length === 0) {
      list.innerHTML = `<p class="tasting-note">${S().shelfEmpty}</p>`;
      return;
    }
    list.innerHTML = shelf
      .slice()
      .reverse()
      .map(
        (cup, idx) => `
        <button type="button" class="shelf-item" data-shelf-idx="${shelf.length - 1 - idx}">
          <span class="shelf-dot" style="background:${cup.colors[1]}"></span>
          <span>${locale === 'zh' ? cup.titleZh : cup.titleEn}</span>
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
  }

  function removeFruit(fruitId: string): void {
    if (config.fruits.length <= 1) return;
    config = { ...config, fruits: config.fruits.filter((f) => f.id !== fruitId) };
    applySimulation(true);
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

  // ==================== HANDS-ON 4-STEP INTERACTIVE GAMEPLAY ====================

  function startInteractiveCraft(): void {
    unlockAudio();
    el('qr-panel').hidden = true;
    el('receipt-panel').hidden = true;
    state.revealing = false;
    state.running = false;
    state.counted = false;
    endAt = READY_TIME;
    craft.metrics = { rinseScore: 90, sliceScore: 100, pourScore: 90, blendScore: 90 };
    enterCraftPhase('rinse');
  }

  function abortCraft(resetTime = true): void {
    craft.phase = 'idle';
    craft.holding = false;
    craft.meter = 0;
    craft.slices = 0;
    world.setManualBlendMotor(null);
    world.setLiveBlendProgress(null);
    stageHost.classList.remove('slice-mode');
    el('craft-hud').hidden = true;
    el('idle-bottom').hidden = false;
    if (resetTime) {
      state.t = 0;
      state.running = false;
      syncHeaderAndStep(true);
      dirty = true;
    }
  }

  function enterCraftPhase(phase: CraftPhase): void {
    craft.phase = phase;
    craft.holding = false;
    craft.meter = 0;
    world.setManualBlendMotor(null);
    world.setLiveBlendProgress(null);
    stageHost.classList.toggle('slice-mode', phase === 'slice');

    if (phase === 'idle') {
      el('craft-hud').hidden = true;
      el('idle-bottom').hidden = false;
      return;
    }

    el('idle-bottom').hidden = true;
    el('craft-hud').hidden = phase === 'serving';

    if (phase === 'rinse') {
      state.t = 1.45;
      state.running = false;
    } else if (phase === 'slice') {
      craft.slices = 0;
      craft.sliceTargetTime = 4.6;
      state.t = 4.6;
      state.running = false;
    } else if (phase === 'pour') {
      state.t = 15.2;
      state.running = false;
    } else if (phase === 'blend') {
      craft.blendClock = 0;
      state.t = 21.35;
      state.running = false;
      world.setLiveBlendProgress(0);
    } else if (phase === 'serving') {
      // Smooth brisk finale pouring into cup + straw + garnish!
      state.t = 24.4;
      endAt = READY_TIME;
      state.running = true;
    }

    syncCraftHud();
    dirty = true;
  }

  function syncCraftHud(): void {
    const p = craft.phase;
    if (p === 'idle' || p === 'serving') return;
    const zh = locale === 'zh';
    const zones = el('gauge-zones');
    const labels = el('gauge-labels');
    const iceBtn = el('craft-ice-btn');
    iceBtn.hidden = p !== 'pour';
    el('craft-ice-count').textContent = `${config.ice}%`;

    if (p === 'rinse') {
      el('craft-step-num').textContent = '01';
      el('craft-title').textContent = zh ? '按住冲洗水果' : 'Hold to Rinse Fruit';
      el('craft-hint').textContent = zh
        ? '按住按钮或空格键倾倒清水，在绿区松手达到最佳洁净度'
        : 'Hold button or Spacebar to rinse — release in the green zone';
      el('craft-action-label').textContent = zh ? '按住冲洗' : 'Hold to Rinse';
      zones.innerHTML = `<div class="gauge-zone" style="width:72%"></div><div class="gauge-zone target" style="width:22%"></div><div class="gauge-zone" style="width:6%"></div>`;
      labels.innerHTML = `<span>${zh ? '待冲洗' : 'Dry'}</span><span class="target">${zh ? '最佳洁净区' : 'CLEAN SWEET SPOT'}</span><span>100%</span>`;
    } else if (p === 'slice') {
      el('craft-step-num').textContent = '02';
      el('craft-title').textContent = zh ? `划过水果切 3 刀 (${craft.slices} / 3)` : `Swipe or Tap to Slice (${craft.slices} / 3)`;
      el('craft-hint').textContent = zh
        ? '直接在 3D 水果上滑动划刀，或点击下方按钮 / 按空格键连切 3 刀'
        : 'Swipe directly across the 3D fruit, or tap Space 3 times';
      el('craft-action-label').textContent = zh ? `起刀切果 (${craft.slices}/3)` : `Slice (${craft.slices}/3)`;
      zones.innerHTML = `<div class="gauge-zone target" style="width:100%"></div>`;
      labels.innerHTML = `<span>1</span><span>2</span><span class="target">${zh ? '3 刀成块' : '3 CLEAN CUTS'}</span>`;
    } else if (p === 'pour') {
      const baseName = zh ? sim.base.zh : sim.base.en;
      el('craft-step-num').textContent = '03';
      el('craft-title').textContent = zh ? `投冰 · 按住倒入${baseName}` : `Add Ice · Hold to Pour ${baseName}`;
      el('craft-hint').textContent = zh
        ? '可先点左侧加冰，再按住倒入基底，精准停在黄金刻度区'
        : 'Tap Ice if needed, then hold Pour and stop inside the golden ratio zone';
      el('craft-action-label').textContent = zh ? `按住倒${baseName}` : `Hold to Pour`;
      zones.innerHTML = `<div class="gauge-zone" style="width:68%"></div><div class="gauge-zone target" style="width:22%"></div><div class="gauge-zone" style="width:10%"></div>`;
      labels.innerHTML = `<span>${zh ? '偏少' : 'Light'}</span><span class="target">${zh ? '黄金配比线' : 'IDEAL RATIO'}</span><span>${zh ? '偏满' : 'Full'}</span>`;
    } else if (p === 'blend') {
      const targetTex = gameMode === 'shop' ? currentOrder.targetTexture : sim.texture.key;
      el('craft-step-num').textContent = '04';
      el('craft-title').textContent = zh ? '按住搅打 · 精准控速停机' : 'Hold to Blend · Release on Target';
      el('craft-hint').textContent = zh
        ? '观察旋涡混色与细腻度条，在高亮目标质感区松手立刻出杯！'
        : 'Watch the vortex mix live — release inside the highlighted texture zone!';
      el('craft-action-label').textContent = zh ? '按住搅打' : 'Hold Blender';
      zones.innerHTML = `
        <div class="gauge-zone${targetTex === 'chunky' ? ' target' : ''}" style="width:36%"></div>
        <div class="gauge-zone${targetTex === 'velvety' ? ' target' : ''}" style="width:44%"></div>
        <div class="gauge-zone${targetTex === 'frothy' ? ' target' : ''}" style="width:20%"></div>`;
      labels.innerHTML = `
        <span class="${targetTex === 'chunky' ? 'target' : ''}">${zh ? '带果粒' : 'Chunky'}</span>
        <span class="${targetTex === 'velvety' ? 'target' : ''}">${zh ? '绵密丝滑' : 'Velvety'}</span>
        <span class="${targetTex === 'frothy' ? 'target' : ''}">${zh ? '轻盈奶泡' : 'Frothy'}</span>`;
    }
    updateGaugeVisual();
  }

  function updateGaugeVisual(): void {
    const pct = Math.max(0, Math.min(100, craft.meter));
    el('gauge-fill').style.width = `${pct.toFixed(1)}%`;
    el('gauge-needle').style.left = `${pct.toFixed(1)}%`;
  }

  function spawnSlashStroke(x1: number, y1: number, x2: number, y2: number): void {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', x1.toFixed(1));
    line.setAttribute('y1', y1.toFixed(1));
    line.setAttribute('x2', x2.toFixed(1));
    line.setAttribute('y2', y2.toFixed(1));
    line.setAttribute('class', 'slash-stroke');
    slashLayer.appendChild(line);
    window.setTimeout(() => line.remove(), 380);
  }

  function performSlice(visualLine?: [number, number, number, number]): void {
    if (craft.phase !== 'slice' || craft.slices >= 3) return;
    unlockAudio();
    craft.slices += 1;
    craft.meter = (craft.slices / 3) * 100;
    synth.playSlice(craft.slices - 1);
    world.triggerChopPulse();

    if (visualLine) {
      spawnSlashStroke(...visualLine);
    } else {
      const y = 38 + craft.slices * 8;
      spawnSlashStroke(28, y + 10, 72, y - 10);
    }

    // Advance knife & fruit split visibly per slice!
    craft.sliceTargetTime = craft.slices === 1 ? 6.1 : craft.slices === 2 ? 7.6 : 12.2;
    syncCraftHud();

    if (craft.slices >= 3) {
      craft.metrics.sliceScore = 100;
      showJudge(locale === 'zh' ? 'PERFECT · 切块利落' : 'PERFECT SLICE!', true);
      craft.autoTransitionAt = performance.now() + 620;
    }
    dirty = true;
  }

  function handleCraftPressStart(): void {
    if (craft.phase === 'idle' || craft.phase === 'serving') return;
    unlockAudio();
    if (craft.phase === 'slice') {
      performSlice();
      return;
    }
    craft.holding = true;
    el('craft-action-btn').classList.add('holding');
  }

  function handleCraftPressEnd(): void {
    if (!craft.holding) return;
    craft.holding = false;
    el('craft-action-btn').classList.remove('holding');

    if (craft.phase === 'rinse' && craft.meter >= 15) {
      const score = zoneScore(craft.meter, 72, 94);
      craft.metrics.rinseScore = score;
      showJudge(
        score >= 90 ? (locale === 'zh' ? 'PERFECT · 洁净透亮' : 'PERFECT RINSE!') : locale === 'zh' ? 'GOOD · 冲洗完成' : 'NICE RINSE',
        score >= 90,
      );
      enterCraftPhase('slice');
    } else if (craft.phase === 'pour' && craft.meter >= 15) {
      const score = zoneScore(craft.meter, 68, 90);
      craft.metrics.pourScore = score;
      showJudge(
        score >= 90 ? (locale === 'zh' ? 'PERFECT · 黄金配比' : 'PERFECT POUR!') : locale === 'zh' ? 'GOOD · 配比完成' : 'GOOD POUR',
        score >= 90,
      );
      enterCraftPhase('blend');
    } else if (craft.phase === 'blend' && craft.meter >= 8) {
      // Actual blend release determines real texture in the served drink!
      const actualBlend = Math.max(20, Math.min(100, Math.round(20 + craft.meter * 0.8)));
      config = { ...config, blend: actualBlend };
      sim = simulateMix(atlas, config);
      world.setSimulation(sim, buildShareUrl());
      renderControls();
      renderFlavorCard();
      renderOrderTicket();

      const targetTex = gameMode === 'shop' ? currentOrder.targetTexture : sim.texture.key;
      const [lo, hi] = targetTex === 'chunky' ? [12, 36] : targetTex === 'velvety' ? [38, 78] : [80, 96];
      const score = zoneScore(craft.meter, lo, hi);
      craft.metrics.blendScore = score;
      showJudge(
        score >= 90
          ? locale === 'zh'
            ? `PERFECT · ${sim.texture.zh}`
            : `PERFECT · ${sim.texture.en.toUpperCase()}`
          : locale === 'zh'
            ? sim.texture.zh
            : sim.texture.en,
        score >= 90,
      );
      enterCraftPhase('serving');
    }
  }

  function onDrinkServed(): void {
    synth.playServeChime();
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

    // Unlock fruit families in Codex
    const newlyUnlocked: string[] = [];
    for (const f of sim.resolvedFruits) {
      if (!progress.unlockedFamilies.includes(f.family.id)) {
        progress.unlockedFamilies.push(f.family.id);
        newlyUnlocked.push(locale === 'zh' ? f.family.zh : f.family.en);
      }
    }

    if (gameMode === 'shop' && craft.phase === 'serving') {
      const ev = evaluateOrder(currentOrder, sim, craft.metrics, atlas, progress.streak);
      progress.served += 1;
      progress.coins += ev.coins;
      if (ev.rank === 'S' || ev.rank === 'A') {
        progress.streak += 1;
        progress.bestStreak = Math.max(progress.bestStreak, progress.streak);
      } else {
        progress.streak = 0;
      }
      saveProgress(progress);
      renderShopStats();

      // Show clean Japanese Cafe Receipt!
      el('receipt-rank').textContent = ev.rank;
      el('receipt-total').textContent = String(ev.totalScore);
      el('receipt-coins').textContent = locale === 'zh' ? `+${ev.coins} 金币` : `+${ev.coins} coins`;
      el('receipt-quote').textContent = locale === 'zh' ? ev.reactionZh : ev.reactionEn;
      el('receipt-list').innerHTML = ev.matchedChecks
        .map((c) => `<div class="receipt-item${c.ok ? ' ok' : ''}">${c.ok ? '✓' : '×'} ${locale === 'zh' ? c.zh : c.en}</div>`)
        .join('');
      const m = craft.metrics;
      el('receipt-craft').innerHTML = locale === 'zh'
        ? `<span>洗 ${m.rinseScore}</span><span>切 ${m.sliceScore}</span><span>倒 ${m.pourScore}</span><span>打 ${m.blendScore}</span>`
        : `<span>Rinse ${m.rinseScore}</span><span>Slice ${m.sliceScore}</span><span>Pour ${m.pourScore}</span><span>Blend ${m.blendScore}</span>`;

      const unlockEl = el('receipt-unlock');
      if (newlyUnlocked.length > 0) {
        unlockEl.hidden = false;
        unlockEl.textContent =
          locale === 'zh'
            ? `图鉴解锁：${newlyUnlocked.join('、')}（${progress.unlockedFamilies.length}/75）`
            : `Codex unlocked: ${newlyUnlocked.join(', ')} (${progress.unlockedFamilies.length}/75)`;
      } else {
        unlockEl.hidden = true;
      }
      el('receipt-panel').hidden = false;
    } else if (newlyUnlocked.length > 0) {
      saveProgress(progress);
      renderShopStats();
      showToast(
        locale === 'zh'
          ? `出品完成！解锁图鉴：${newlyUnlocked.join('、')}`
          : `Served! Unlocked Codex: ${newlyUnlocked.join(', ')}`,
      );
    }

    craft.phase = 'idle';
    el('craft-hud').hidden = true;
    el('idle-bottom').hidden = false;
    syncHeaderAndStep(true);
  }

  function nextOrder(): void {
    unlockAudio();
    orderCounter += 1;
    currentOrder = generateOrder(atlas, orderCounter);
    el('receipt-panel').hidden = true;
    synth.playOrderBell();
    renderOrderTicket();
    renderFamilyPills();
    seek(0);
    showToast(
      locale === 'zh'
        ? `新客进店：${currentOrder.customerZh}（${currentOrder.titleZh}）`
        : `New customer: ${currentOrder.customerEn} — ${currentOrder.titleEn}`,
    );
  }

  // ==================== PLAYBACK / TIMELINE HELPERS ====================

  function buildStepDots(): void {
    el('step-dots').innerHTML = STEPS.map(
      (st, idx) => `<button type="button" class="step-dot" data-step="${idx}" title="${S().steps[st.key][0]}"><span></span></button>`,
    ).join('');
    document.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => {
      b.addEventListener('click', () => seek(STEPS[Number(b.dataset.step)].view));
    });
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
      el('step-name').textContent =
        idx === 0 && !state.running
          ? locale === 'zh'
            ? '选好水果，亲手调制'
            : 'Pick fruits & craft hands-on'
          : name;
      el('step-note').textContent =
        idx === 0 && !state.running
          ? locale === 'zh'
            ? '点击「亲手调制」体验按住冲洗、划刀切果、投冰倒奶与精准控速搅打。'
            : 'Hit Craft Hands-On to rinse, swipe-slice, pour to the line, and hit the blend sweet spot.'
          : note;
      document.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b, i) => {
        b.classList.toggle('done', i < idx);
        b.classList.toggle('now', i === idx);
      });
    }

    const done = state.t >= READY_TIME - 0.05 && !state.revealing;
    el('play-label').textContent = state.running
      ? s.playPause
      : done
        ? s.playAgain
        : locale === 'zh'
          ? '亲手调制'
          : 'Craft Hands-On';
    el('play-icon').innerHTML = state.running ? PLAY_ICON.pause : done ? PLAY_ICON.restart : PLAY_ICON.play;
    el('qr-label').textContent = state.revealing ? s.qrBack : s.qrMorph;

    timelineInput.value = String(t.toFixed(2));
    setRangeFill(timelineInput);
    el('clock').textContent = `${String(Math.floor(t)).padStart(2, '0')} / 36s`;

    if (done && !state.counted) {
      state.counted = true;
      onDrinkServed();
    }
  }

  function syncSettingsUI(): void {
    const s = S();
    el('speed-btn').textContent = state.speed === 0.5 ? s.speedSlow : state.speed === 2 ? s.speedFast : s.speedNormal;
    el('motion-btn').classList.toggle('active', state.motion);
    el('motion-val').textContent = state.motion ? s.on : s.off;
    el('sound-btn').classList.toggle('active', soundWanted);
    el('sound-val').textContent = soundWanted ? s.on : s.off;
    el('quality-btn').classList.toggle('active', !state.lowQuality);
    el('quality-val').textContent = state.lowQuality ? s.qualityLite : s.qualityStd;
  }

  function seek(t: number): void {
    abortCraft(false);
    state.revealing = false;
    endAt = READY_TIME;
    state.t = Math.max(0, Math.min(READY_TIME, t));
    state.running = false;
    el('qr-panel').hidden = true;
    el('receipt-panel').hidden = true;
    syncHeaderAndStep(true);
    dirty = true;
  }

  function toggleAutoDemo(): void {
    unlockAudio();
    abortCraft(false);
    el('qr-panel').hidden = true;
    el('receipt-panel').hidden = true;
    if (state.t >= READY_TIME - 0.05) {
      state.t = 0;
      state.counted = false;
    }
    endAt = READY_TIME;
    state.revealing = false;
    state.running = !state.running;
    syncHeaderAndStep(true);
    dirty = true;
  }

  function toggleQrMorph(): void {
    if (state.revealing) {
      seek(READY_TIME);
      return;
    }
    abortCraft(false);
    el('receipt-panel').hidden = true;
    const shareUrl = buildShareUrl();
    try {
      world.setUrl(shareUrl);
    } catch {}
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
    void navigator.clipboard?.writeText(buildShareUrl()).catch(() => {});
    showToast(S().copiedToast);
  }

  function switchTab(which: 'lab' | 'presets' | 'params'): void {
    el('tab-lab').classList.toggle('active', which === 'lab');
    el('tab-presets').classList.toggle('active', which === 'presets');
    el('tab-params').classList.toggle('active', which === 'params');
    el('view-lab').hidden = which !== 'lab';
    el('view-presets').hidden = which !== 'presets';
    el('view-params').hidden = which !== 'params';
  }

  function setMode(next: GameMode): void {
    gameMode = next;
    el('mode-shop').classList.toggle('active', next === 'shop');
    el('mode-sandbox').classList.toggle('active', next === 'sandbox');
    el('receipt-panel').hidden = true;
    renderShopStats();
    renderOrderTicket();
    renderFamilyPills();
    syncCraftHud();
  }

  // ==================== EVENT BINDINGS ====================

  el('mode-shop').addEventListener('click', () => setMode('shop'));
  el('mode-sandbox').addEventListener('click', () => setMode('sandbox'));
  el('skip-order').addEventListener('click', nextOrder);
  el('next-order-btn').addEventListener('click', nextOrder);
  el('receipt-close').addEventListener('click', () => {
    el('receipt-panel').hidden = true;
  });
  el('receipt-qr-btn').addEventListener('click', toggleQrMorph);

  el('tab-lab').addEventListener('click', () => switchTab('lab'));
  el('tab-presets').addEventListener('click', () => switchTab('presets'));
  el('tab-params').addEventListener('click', () => switchTab('params'));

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

  el('play-btn').addEventListener('click', () => {
    if (state.running) {
      state.running = false;
      syncHeaderAndStep(true);
      return;
    }
    startInteractiveCraft();
  });

  el('auto-demo-btn').addEventListener('click', toggleAutoDemo);
  el('reset-btn').addEventListener('click', () => seek(0));
  el('qr-btn').addEventListener('click', toggleQrMorph);
  el('qr-close').addEventListener('click', () => seek(READY_TIME));
  el('share-btn').addEventListener('click', copyShareLink);
  el('copy-url-btn').addEventListener('click', copyShareLink);

  el('save-qr-btn').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = world.exportQrPng(locale === 'zh' ? sim.titleZh : sim.titleEn);
    a.download = 'voxel-recipe-qr.png';
    a.click();
  });

  el('snapshot-btn').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = world.capturePng(state.t, performance.now() * 0.001, state.orbit);
    a.download = `voxel-milkshake-${Date.now()}.png`;
    a.click();
    showToast(S().screenshotSaved);
  });

  timelineInput.addEventListener('input', (ev) => seek(Number((ev.target as HTMLInputElement).value)));

  // Craft HUD controls
  el('craft-abort').addEventListener('click', () => abortCraft(true));
  el('craft-ice-btn').addEventListener('click', () => {
    unlockAudio();
    synth.playIceClink();
    config = { ...config, ice: config.ice >= 90 ? 0 : Math.min(100, config.ice + 25) };
    applySimulation(false);
    el('craft-ice-count').textContent = `${config.ice}%`;
  });

  const craftBtn = el('craft-action-btn');
  craftBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    handleCraftPressStart();
  });
  window.addEventListener('pointerup', handleCraftPressEnd);
  window.addEventListener('pointercancel', handleCraftPressEnd);

  // Keyboard support: Spacebar to hold/chop!
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat) return;
    if (document.activeElement?.tagName === 'INPUT') return;
    if (craft.phase !== 'idle' && craft.phase !== 'serving') {
      e.preventDefault();
      handleCraftPressStart();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') handleCraftPressEnd();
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
    soundWanted = !soundWanted;
    synth.setEnabled(soundWanted);
    syncSettingsUI();
  });

  el('quality-btn').addEventListener('click', () => {
    state.lowQuality = !state.lowQuality;
    world.setQuality(state.lowQuality);
    syncSettingsUI();
    dirty = true;
  });

  // 3D Stage Pointer: Swipe-to-Slice during Phase 2, 360° Orbit otherwise!
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let startOrbit = 0;
  let slicedThisSwipe = false;

  stageHost.addEventListener('pointerdown', (e) => {
    unlockAudio();
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    startOrbit = state.targetOrbit;
    slicedThisSwipe = false;
    stageHost.setPointerCapture(e.pointerId);
  });

  stageHost.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    if (craft.phase === 'slice') {
      const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
      if (!slicedThisSwipe && dist > 48) {
        slicedThisSwipe = true;
        const rect = stageHost.getBoundingClientRect();
        const x1 = ((startX - rect.left) / rect.width) * 100;
        const y1 = ((startY - rect.top) / rect.height) * 100;
        const x2 = ((e.clientX - rect.left) / rect.width) * 100;
        const y2 = ((e.clientY - rect.top) / rect.height) * 100;
        performSlice([x1, y1, x2, y2]);
      }
      return;
    }
    state.targetOrbit = startOrbit + (e.clientX - startX) * 0.009;
    dirty = true;
  });

  const endStageDrag = (e: PointerEvent) => {
    if (dragging && craft.phase === 'slice' && !slicedThisSwipe) {
      const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
      if (dist < 18) performSlice();
    }
    dragging = false;
  };
  stageHost.addEventListener('pointerup', endStageDrag);
  stageHost.addEventListener('pointercancel', () => {
    dragging = false;
  });

  window.addEventListener('resize', () => {
    world.resize();
    dirty = true;
  });

  // Boot
  world.setMotion(state.motion);
  buildStepDots();
  applySimulation(true);
  applyLocale();
  setMode(gameMode);
  el('loading').hidden = true;

  // Main Animation & Interactive Simulation Loop
  function frame(now: number): void {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    // 1. Hands-on crafting live physics
    if (craft.phase === 'rinse' && craft.holding) {
      craft.meter = Math.min(100, craft.meter + dt * 44);
      state.t = 1.45 + (craft.meter / 100) * 2.55;
      updateGaugeVisual();
      dirty = true;
      if (craft.meter >= 100) handleCraftPressEnd();
    } else if (craft.phase === 'slice') {
      if (state.t < craft.sliceTargetTime) {
        state.t = Math.min(craft.sliceTargetTime, state.t + dt * 8.5);
        dirty = true;
      }
      if (craft.autoTransitionAt > 0 && now >= craft.autoTransitionAt) {
        craft.autoTransitionAt = 0;
        enterCraftPhase('pour');
      }
    } else if (craft.phase === 'pour' && craft.holding) {
      craft.meter = Math.min(100, craft.meter + dt * 42);
      state.t = 15.2 + (craft.meter / 100) * 4.55;
      updateGaugeVisual();
      dirty = true;
      if (craft.meter >= 100) handleCraftPressEnd();
    } else if (craft.phase === 'blend' && craft.holding) {
      craft.meter = Math.min(100, craft.meter + dt * 36);
      craft.blendClock += dt;
      world.setManualBlendMotor(craft.blendClock, 1);
      world.setLiveBlendProgress(craft.meter / 100);
      updateGaugeVisual();
      dirty = true;
      if (craft.meter >= 100) handleCraftPressEnd();
    } else if (craft.phase === 'blend' && !craft.holding) {
      world.setManualBlendMotor(null);
    }

    // 2. Timeline / Serving finale playback
    if (state.running) {
      const pace = craft.phase === 'serving' ? 2.1 : state.speed;
      state.t += dt * pace;
      if (state.t >= endAt) {
        state.t = endAt;
        state.running = false;
      }
      dirty = true;
    }

    // 3. Smooth camera orbit
    const orbitDiff = state.targetOrbit - state.orbit;
    if (Math.abs(orbitDiff) > 0.0005) {
      state.orbit += orbitDiff * Math.min(1, dt * 10);
      dirty = true;
    }

    // 4. Procedural Audio sync
    const isBlasting = craft.phase === 'blend' && craft.holding;
    const isRinsingOrPouring = (craft.phase === 'rinse' || craft.phase === 'pour') && craft.holding;
    const motor = isBlasting ? 1 : motorEnvelope(state.t);
    synth.update(state.t, state.running || isBlasting || isRinsingOrPouring, motor, config.blend);

    // 5. Render
    if (dirty || state.running || craft.holding || state.t < 6.8) {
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
