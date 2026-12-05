import './style.css';

import { loadAtlasIndex, searchFruits, thumbUrl } from './catalog/atlas.js';
import { BASE_LIQUIDS } from './simulation/engine.js';
import {
  blenderTextureKey,
  createKitchenGame,
  getFacingTile,
  interactAction,
  interactPrimary,
  setCrateFruit,
  stepKitchen,
  triggerDash,
  type KitchenGameState,
} from './game/kitchenSim.js';
import { loadProgress, saveProgress } from './game/orders.js';
import { KitchenScene } from './scene/kitchenScene.js';
import { WorkbenchSynth } from './audio/synth.js';
import { detectLocale } from './i18n/translations.js';
import type { AtlasIndex, BaseLiquidId, Locale, TextureSummary } from './types.js';

function el<T extends Element = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as unknown as T;
}

const TEX_LABEL: Record<TextureSummary['key'], [string, string]> = {
  chunky: ['Chunky', '带果粒'],
  velvety: ['Velvety', '绵密丝滑'],
  frothy: ['Frothy', '轻盈奶泡'],
};

const BASE_LABEL: Record<BaseLiquidId, [string, string]> = {
  milk: ['Milk', '牛奶'],
  oat: ['Oat', '燕麦奶'],
  yogurt: ['Yogurt', '酸奶'],
  coconut: ['Coconut', '椰乳'],
  ice: ['Ice', '冰沙'],
};

async function boot(): Promise<void> {
  const atlas: AtlasIndex = await loadAtlasIndex();
  const fruitMap = new Map(atlas.fruits.map((f) => [f.id, f]));
  const familyMap = new Map(atlas.groups.map((g) => [g.id, g]));

  let locale: Locale = detectLocale();
  const saved = loadProgress();
  let mode: 'rush' | 'free' = 'rush';
  let game: KitchenGameState = createKitchenGame(atlas, mode, undefined, saved.unlockedFamilies);
  let activeCrateSlot = 0;
  let searchQuery = '';
  let famFilter = 'all';

  const synth = new WorkbenchSynth();
  let soundOn = true;
  const unlockAudio = () => {
    if (soundOn && !synth.isEnabled()) synth.setEnabled(true);
  };

  const host = el('canvas-host');
  const scene = new KitchenScene(host, atlas);
  scene.buildRoom(game);

  const worldOverlay = el('world-overlay');
  const floatPops = el('float-pops');
  let toastTimer: number | undefined;
  let shiftModalShown = false;

  function zh(): boolean {
    return locale === 'zh';
  }

  function showToast(msg: string): void {
    const t = el('toast');
    t.textContent = msg;
    t.classList.add('visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => t.classList.remove('visible'), 2200);
  }

  function spawnWorldPop(tx: number, tz: number, text: string, miss = false): void {
    const pos = scene.projectTileTop(tx - 0.5, tz - 0.5, 1.9);
    const node = document.createElement('div');
    node.className = `float-pop${miss ? ' miss' : ''}`;
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
    node.textContent = text;
    floatPops.appendChild(node);
    window.setTimeout(() => node.remove(), 980);
  }

  function fruitShortName(fruitId: string): string {
    const f = fruitMap.get(fruitId);
    if (!f) return fruitId;
    const fam = familyMap.get(f.family);
    return zh() ? fam?.zh ?? f.name : fam?.en ?? f.name;
  }

  function applyLocale(): void {
    document.documentElement.lang = zh() ? 'zh-CN' : 'en';
    document.title = zh() ? '体素冷饮厨房 · 胡闹风 456 水果奶昔游戏' : 'Voxel Cold Workshop · 3D Voxel Kitchen Game';
    el('brand-title').textContent = zh() ? '体素冷饮厨房' : 'Voxel Cold Kitchen';
    el('lbl-score').textContent = zh() ? '得分' : 'SCORE';
    el('lbl-combo').textContent = zh() ? '连击' : 'COMBO';
    el('lbl-timer').textContent = zh() ? '时间' : 'TIME';
    el('mode-btn').textContent = mode === 'rush' ? (zh() ? '营业狂潮' : 'Kitchen Rush') : (zh() ? '自由厨房' : 'Free Kitchen');
    el('crates-btn').textContent = zh() ? '456 货架' : '456 Crates';
    el('sound-btn').textContent = zh() ? (soundOn ? '音效 开' : '音效 关') : soundOn ? 'Audio On' : 'Audio Off';
    el('lang-btn').textContent = zh() ? 'EN' : '中文';
    el('lbl-interact').textContent = zh() ? '拿取 / 放下' : 'Grab / Drop';
    el('lbl-action').textContent = zh() ? '切果 / 搅打' : 'Chop / Blend';
    el('lbl-dash').textContent = zh() ? '冲刺' : 'Dash';
    el('lbl-restart').textContent = zh() ? '重开' : 'Reset';
    el('modal-title').textContent = zh() ? '配置厨房 4 个水果货架' : 'Stock Your 4 Kitchen Fruit Crates';
    el('random-crates-btn').textContent = zh() ? '随机换货' : 'Random 4';
    el('crates-close').textContent = zh() ? '完成 ×' : 'Done ×';
    el<HTMLInputElement>('atlas-search').placeholder = zh()
      ? '搜索 456 款水果（如 榴莲、草莓、芒果、ST-01）…'
      : 'Search 456 fruits (durian, mango, strawberry, ST-01)…';
    el('shift-title').textContent = zh() ? '本轮营业结束！' : 'Shift Complete!';
    el('s-lbl-score').textContent = zh() ? '总得分' : 'SCORE';
    el('s-lbl-cups').textContent = zh() ? '出品杯数' : 'CUPS';
    el('s-lbl-codex').textContent = zh() ? '图鉴解锁' : 'CODEX';
    el('shift-retry').textContent = zh() ? '再来一局' : 'Play Again';
    el('shift-free').textContent = zh() ? '去自由厨房' : 'Free Kitchen';
    renderOrders();
    renderCratesModal();
  }

  function renderOrders(): void {
    const bar = el('orders-bar');
    if (game.mode === 'free') {
      bar.innerHTML = `<div class="order-card" style="width:auto;max-width:280px">
        <div class="order-fruit-names">${zh() ? '自由厨房：任意混搭 1–3 种水果与基底，随时在「456 货架」更换全图鉴水果！' : 'Free Kitchen: Mix any 1–3 fruits & bases. Swap crates anytime in 456 Crates!'}</div>
      </div>`;
      return;
    }

    bar.innerHTML = game.orders
      .map((ord) => {
        const pct = Math.max(0, Math.min(100, (ord.timeLeft / ord.maxTime) * 100));
        const cls = pct < 28 ? 'low' : pct < 55 ? 'mid' : '';
        const imgs = ord.fruitIds
          .map((id) => `<img src="${thumbUrl(id)}" alt="${id}" />`)
          .join('');
        const names = ord.fruitIds.map((id) => fruitShortName(id)).join(' + ');
        const baseColor = BASE_LIQUIDS[ord.base].color;
        const baseName = zh() ? BASE_LABEL[ord.base][1] : BASE_LABEL[ord.base][0];
        const texName = zh() ? TEX_LABEL[ord.texture][1] : TEX_LABEL[ord.texture][0];
        return `
        <div class="order-card">
          <div class="order-fruits">
            ${imgs}
            <div class="order-fruit-names">${names}</div>
          </div>
          <div class="order-tags">
            <span class="order-base"><i style="background:${baseColor}"></i>${baseName}</span>
            <span class="order-tex">${texName}</span>
          </div>
          <div class="order-timer"><div class="order-timer-fill ${cls}" style="width:${pct.toFixed(1)}%"></div></div>
        </div>`;
      })
      .join('');
  }

  function renderHudNumbers(): void {
    el('val-score').textContent = String(game.score);
    el('val-combo').textContent = `×${game.combo}`;
    if (game.mode === 'free') {
      el('val-timer').textContent = '∞';
    } else {
      const s = Math.ceil(game.shiftTimeLeft);
      const m = Math.floor(s / 60);
      const r = s % 60;
      el('val-timer').textContent = `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
    }

    // Dynamic contextual action hint based on what the chef is holding & facing!
    const tile = getFacingTile(game);
    const hold = game.chef.holding;
    let hint = zh()
      ? 'WASD / 方向键自由跑动 · Shift 冲刺 · 或直接点击任意工位自动跑过去操作'
      : 'WASD / Arrows to run · Shift Dash · Or click any station to walk & act';

    if (tile) {
      if (tile.kind === 'crate' && tile.crateSlot !== undefined && !hold) {
        const name = fruitShortName(game.crateFruits[tile.crateSlot]);
        hint = zh() ? `按 [SPACE] 拿取「${name}」` : `Press [SPACE] to grab ${name}`;
      } else if (tile.kind === 'sink' && hold?.kind === 'whole_fruit') {
        hint = zh() ? '按 [SPACE] 放入水池自动冲洗（洗净出杯额外加分！）' : 'Press [SPACE] to auto-rinse in sink (+bonus!)';
      } else if (tile.kind === 'chop' && hold?.kind === 'whole_fruit' && !tile.item) {
        hint = zh() ? '按 [SPACE] 放上案板，再按住 [E] 快速切果' : 'Press [SPACE] to place, then hold [E] to chop';
      } else if (tile.kind === 'chop' && tile.item?.kind === 'whole_fruit') {
        hint = zh() ? '按住或连按 [E] 切果成块！' : 'Hold or tap [E] to chop fruit!';
      } else if (tile.kind === 'chop' && !hold && tile.item?.kind === 'chopped_fruit') {
        hint = zh() ? '按 [SPACE] 端起果块，送去左侧搅拌机' : 'Press [SPACE] to pick up chopped fruit for blender';
      } else if (tile.kind === 'dispenser' && tile.baseId && !hold) {
        const b = zh() ? BASE_LABEL[tile.baseId][1] : BASE_LABEL[tile.baseId][0];
        hint = zh() ? `按 [SPACE] 接一壶「${b}」` : `Press [SPACE] to grab ${b} pitcher`;
      } else if (tile.kind === 'blender' && tile.blender) {
        const b = tile.blender;
        if (hold?.kind === 'chopped_fruit') {
          hint = zh() ? '按 [SPACE] 投入果块（最多混搭 3 种！）' : 'Press [SPACE] to add fruit chunks (up to 3!)';
        } else if (hold?.kind === 'base_pitcher') {
          hint = zh() ? '按 [SPACE] 倒入乳基底' : 'Press [SPACE] to pour liquid base';
        } else if (hold?.kind === 'cup_empty' && b.blendProgress >= 15) {
          hint = zh() ? '按 [SPACE] 接满奶昔出杯！' : 'Press [SPACE] to pour milkshake into cup!';
        } else if (b.fruits.length > 0 && !b.running && b.blendProgress === 0) {
          hint = zh() ? '按 [E] 或 [SPACE] 启动搅拌机（它会自己运转，你可以去忙别的！）' : 'Press [E] to start blender (runs on its own while you prep!)';
        } else if (b.running) {
          hint = zh() ? '按 [E] 停机 · 或直接拿空杯过来接走（注意别过打！）' : 'Press [E] to stop · or grab an empty cup to pour before overflow!';
        }
      } else if (tile.kind === 'cups' && !hold) {
        hint = zh() ? '按 [SPACE] 拿一个冰镇玻璃杯' : 'Press [SPACE] to grab an empty glass cup';
      } else if (tile.kind === 'pass' && hold?.kind === 'cup_filled') {
        hint = zh() ? '按 [SPACE] 立刻出餐交付订单！' : 'Press [SPACE] to serve milkshake at the pass!';
      } else if (tile.kind === 'trash' && hold) {
        hint = zh() ? '按 [SPACE] 丢弃手中物品' : 'Press [SPACE] to toss item in trash';
      }
    }
    el('action-hint').textContent = hint;
  }

  function renderWorldOverlays(): void {
    const html: string[] = [];

    for (const tile of game.tiles) {
      if (tile.kind === 'floor' || tile.kind === 'counter') continue;

      // 1. Live Progress HUDs for Chopping / Rinsing / Blenders
      if (tile.kind === 'chop' && tile.item?.kind === 'whole_fruit' && tile.item.chopProgress > 0) {
        const pos = scene.projectTileTop(tile.x, tile.z, 1.55);
        html.push(`<div class="station-hud" style="left:${pos.x}px;top:${pos.y}px">
          <div class="station-hud-row"><span>${zh() ? '切果中' : 'CHOP'}</span><span>${Math.round(tile.item.chopProgress)}%</span></div>
          <div class="mini-bar"><div class="mini-bar-fill" style="width:${tile.item.chopProgress}%"></div></div>
        </div>`);
        continue;
      }

      if (tile.kind === 'sink' && tile.item?.kind === 'whole_fruit') {
        const pos = scene.projectTileTop(tile.x, tile.z, 1.55);
        const pct = tile.item.rinsed ? 100 : Math.min(100, ((tile.rinseTimer ?? 0) / 1.35) * 100);
        html.push(`<div class="station-hud" style="left:${pos.x}px;top:${pos.y}px">
          <div class="station-hud-row"><span>${tile.item.rinsed ? (zh() ? '✓ 洗净' : '✓ CLEAN') : (zh() ? '冲洗中' : 'RINSING')}</span></div>
          <div class="mini-bar"><div class="mini-bar-fill ${tile.item.rinsed ? 'ready' : ''}" style="width:${pct.toFixed(0)}%"></div></div>
        </div>`);
        continue;
      }

      if (tile.kind === 'blender' && tile.blender && (tile.blender.fruits.length > 0 || tile.blender.base)) {
        const b = tile.blender;
        const pos = scene.projectTileTop(tile.x, tile.z, 1.95);
        const warn = b.blendProgress >= 90 || b.overblended;
        const tex = blenderTextureKey(b.blendProgress);
        const label = b.overblended
          ? zh() ? '⚠ 过打!' : '⚠ OVER!'
          : b.blendProgress >= 15
            ? zh() ? TEX_LABEL[tex][1] : TEX_LABEL[tex][0]
            : b.base
              ? zh() ? '按 E 搅打' : 'Press E'
              : zh() ? '可加基底' : '+Base/E';
        const icons = b.fruits.map((f) => `<img src="${thumbUrl(f.id)}" />`).join('');
        const pct = Math.min(100, b.blendProgress);
        html.push(`<div class="station-hud${warn ? ' warn' : ''}" style="left:${pos.x}px;top:${pos.y}px">
          <div class="station-hud-row">
            <span class="station-hud-icons">${icons}</span>
            <span>${label}</span>
          </div>
          <div class="mini-bar"><div class="mini-bar-fill ${warn ? 'warn' : b.blendProgress >= 15 ? 'ready' : ''}" style="width:${pct.toFixed(0)}%"></div></div>
        </div>`);
        continue;
      }

      // 2. Subtle quiet station labels so players always know every station at a glance
      let tag = '';
      if (tile.kind === 'crate' && tile.crateSlot !== undefined) {
        tag = fruitShortName(game.crateFruits[tile.crateSlot]);
      } else if (tile.kind === 'sink') {
        tag = zh() ? '水池' : 'Sink';
      } else if (tile.kind === 'dispenser' && tile.baseId) {
        tag = zh() ? BASE_LABEL[tile.baseId][1] : BASE_LABEL[tile.baseId][0];
      } else if (tile.kind === 'cups') {
        tag = zh() ? '杯架' : 'Cups';
      } else if (tile.kind === 'pass' && tile.x === 7) {
        tag = zh() ? '出餐口' : 'Serve';
      } else if (tile.kind === 'trash') {
        tag = zh() ? '垃圾桶' : 'Trash';
      } else if (tile.kind === 'blender') {
        tag = zh() ? '搅拌机' : 'Blender';
      } else if (tile.kind === 'chop' && tile.x === 5) {
        tag = zh() ? '切案' : 'Chop';
      }

      if (tag) {
        const pos = scene.projectTileTop(tile.x, tile.z, tile.kind === 'crate' ? 1.55 : 1.38);
        html.push(`<div class="station-tag" style="left:${pos.x}px;top:${pos.y}px">${tag}</div>`);
      }
    }

    worldOverlay.innerHTML = html.join('');
  }

  // ==================== 456-FRUIT CRATE STOCKING MODAL ====================

  function renderCratesModal(): void {
    el('codex-badge').textContent = zh()
      ? `图鉴已解锁 ${game.unlockedFamilies.length} / ${atlas.groups.length}`
      : `Codex ${game.unlockedFamilies.length} / ${atlas.groups.length}`;

    // 4 active crate slots
    el('crate-slots').innerHTML = game.crateFruits
      .map((id, slot) => {
        const f = fruitMap.get(id);
        return `
        <button type="button" class="crate-slot-btn${slot === activeCrateSlot ? ' active' : ''}" data-slot="${slot}">
          <img src="${thumbUrl(id)}" alt="${id}" />
          <span>
            <small>${zh() ? `货架 0${slot + 1}` : `CRATE 0${slot + 1}`}</small>
            <strong>${fruitShortName(id)} · ${f?.name ?? id}</strong>
          </span>
        </button>`;
      })
      .join('');

    el('crate-slots').querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((b) => {
      b.addEventListener('click', () => {
        activeCrateSlot = Number(b.dataset.slot);
        renderCratesModal();
      });
    });

    // Family filter chips (highlighting unlocked codex families!)
    const unlockedSet = new Set(game.unlockedFamilies);
    el('atlas-families').innerHTML = [
      `<button type="button" class="fam-chip${famFilter === 'all' ? ' active' : ''}" data-fam="all">${zh() ? '全部 75 类' : 'All 75'}</button>`,
      ...atlas.groups.map(
        (g) =>
          `<button type="button" class="fam-chip${famFilter === g.id ? ' active' : ''}${unlockedSet.has(g.id) ? ' unlocked' : ''}" data-fam="${g.id}">${
            unlockedSet.has(g.id) ? '✓ ' : ''
          }${zh() ? g.zh : g.en}</button>`,
      ),
    ].join('');

    el('atlas-families').querySelectorAll<HTMLButtonElement>('[data-fam]').forEach((b) => {
      b.addEventListener('click', () => {
        famFilter = b.dataset.fam!;
        renderCratesModal();
      });
    });

    const matches = searchFruits(atlas, searchQuery, famFilter);
    const slice = !searchQuery && famFilter === 'all' ? matches.slice(0, 96) : matches;
    el('atlas-grid').innerHTML = slice
      .map(
        (f) => `
        <button type="button" class="atlas-card" data-pick="${f.id}">
          <img src="${thumbUrl(f.id)}" alt="${f.name}" loading="lazy" />
          <strong>${f.name}</strong>
          <small>${fruitShortName(f.id)}</small>
        </button>`,
      )
      .join('');

    el('atlas-grid').querySelectorAll<HTMLButtonElement>('[data-pick]').forEach((b) => {
      b.addEventListener('click', () => {
        const picked = b.dataset.pick!;
        setCrateFruit(game, activeCrateSlot, picked);
        scene.syncCrates(game.crateFruits);
        activeCrateSlot = (activeCrateSlot + 1) % 4;
        renderCratesModal();
        showToast(zh() ? `已上架「${fruitShortName(picked)}」` : `Stocked ${fruitShortName(picked)}`);
      });
    });
  }

  function restartGame(nextMode: 'rush' | 'free'): void {
    mode = nextMode;
    shiftModalShown = false;
    el('shift-modal').hidden = true;
    game = createKitchenGame(atlas, mode, game.crateFruits, game.unlockedFamilies);
    applyLocale();
    renderOrders();
    renderHudNumbers();
  }

  // ==================== INPUTS: KEYBOARD + MOUSE CLICK-TO-ACT ====================

  const keys = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (document.activeElement?.tagName === 'INPUT') return;
    if (!el('crates-modal').hidden) {
      if (e.code === 'Escape') el('crates-modal').hidden = true;
      return;
    }
    unlockAudio();
    keys.add(e.code);

    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) interactPrimary(game, atlas);
    } else if (e.code === 'KeyE' || e.code === 'KeyF') {
      e.preventDefault();
      if (!e.repeat) interactAction(game, atlas);
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      e.preventDefault();
      if (!e.repeat) triggerDash(game);
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  // Direct click on any 3D station -> Chef runs there and interacts!
  host.addEventListener('pointerdown', (e) => {
    if (!el('crates-modal').hidden || !el('shift-modal').hidden) return;
    unlockAudio();
    const hit = scene.pickTileAt(e.clientX, e.clientY);
    if (!hit) return;
    game.chef.targetTile = { x: hit.x, z: hit.z, interactOnArrive: true };
  });

  // Arcade buttons
  el('btn-interact').addEventListener('click', () => {
    unlockAudio();
    interactPrimary(game, atlas);
  });
  el('btn-action').addEventListener('click', () => {
    unlockAudio();
    interactAction(game, atlas);
  });
  el('btn-dash').addEventListener('click', () => {
    unlockAudio();
    triggerDash(game);
  });
  el('btn-restart').addEventListener('click', () => restartGame(mode));

  el('mode-btn').addEventListener('click', () => {
    restartGame(mode === 'rush' ? 'free' : 'rush');
    showToast(mode === 'rush' ? (zh() ? '已切换：营业狂潮（3 分钟接单）' : 'Kitchen Rush (3-min shift)') : (zh() ? '已切换：自由厨房（无计时）' : 'Free Kitchen (no timer)'));
  });

  el('crates-btn').addEventListener('click', () => {
    el('crates-modal').hidden = false;
    renderCratesModal();
  });
  el('crates-close').addEventListener('click', () => {
    el('crates-modal').hidden = true;
  });
  el('random-crates-btn').addEventListener('click', () => {
    const used = new Set<string>();
    for (let slot = 0; slot < 4; slot++) {
      let pick = atlas.fruits[Math.floor(Math.random() * atlas.fruits.length)];
      let guard = 0;
      while (used.has(pick.family) && guard++ < 30) {
        pick = atlas.fruits[Math.floor(Math.random() * atlas.fruits.length)];
      }
      used.add(pick.family);
      setCrateFruit(game, slot, pick.id);
    }
    scene.syncCrates(game.crateFruits);
    renderCratesModal();
    showToast(zh() ? '4 个货架已随机更换新品种！' : 'Stocked 4 random fruit cultivars!');
  });
  el<HTMLInputElement>('atlas-search').addEventListener('input', (ev) => {
    searchQuery = (ev.target as HTMLInputElement).value;
    renderCratesModal();
  });

  el('sound-btn').addEventListener('click', () => {
    soundOn = !soundOn;
    synth.setEnabled(soundOn);
    applyLocale();
  });

  el('lang-btn').addEventListener('click', () => {
    locale = zh() ? 'en' : 'zh';
    try {
      window.localStorage?.setItem('vcw-lang', locale);
    } catch {}
    applyLocale();
  });

  el('shift-retry').addEventListener('click', () => restartGame('rush'));
  el('shift-free').addEventListener('click', () => restartGame('free'));

  window.addEventListener('resize', () => scene.resize());

  applyLocale();

  // ==================== MAIN 60FPS GAME LOOP ====================
  let lastNow = performance.now();
  let lastHudSync = 0;

  function tick(now: number): void {
    const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;

    const modalOpen = !el('crates-modal').hidden || !el('shift-modal').hidden;
    if (!modalOpen && !game.shiftOver) {
      let moveX = 0;
      let moveZ = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) moveZ -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) moveZ += 1;
      const holdingChop = keys.has('KeyE') || keys.has('KeyF');

      stepKitchen(game, atlas, dt, { moveX, moveZ, holdingChop });
    }

    // Consume events -> Audio + 3D particles + floating world popups
    if (game.events.length > 0) {
      const evs = game.events.splice(0, game.events.length);
      scene.consumeEvents(evs);
      for (const ev of evs) {
        if (ev.type === 'pickup') synth.playPickup();
        else if (ev.type === 'place') synth.playPlace();
        else if (ev.type === 'dash') synth.playDash();
        else if (ev.type === 'chop') synth.playSlice(Math.floor(Math.random() * 3));
        else if (ev.type === 'chop_done') {
          synth.playJudge(true);
          spawnWorldPop(ev.x, ev.z, zh() ? '切好!' : 'CHOPPED!');
        } else if (ev.type === 'rinse_done') {
          synth.playIceClink();
          spawnWorldPop(ev.x, ev.z, zh() ? '洗净 +分' : 'CLEAN!');
        } else if (ev.type === 'blend_warn') {
          synth.playAlarm();
          spawnWorldPop(ev.x, ev.z, zh() ? '⚠ 快停机!' : '⚠ OVERFLOW!', true);
        } else if (ev.type === 'pour_cup') {
          synth.playIceClink();
        } else if (ev.type === 'trash') {
          synth.playTrash();
        } else if (ev.type === 'serve_ok') {
          synth.playComboServe(ev.combo ?? 1);
          spawnWorldPop(ev.x, ev.z, ev.label ?? '+100');
          // Save codex & stats
          const p = loadProgress();
          p.coins += Math.round((ev.score ?? 50) * 0.5);
          p.served += 1;
          p.unlockedFamilies = [...game.unlockedFamilies];
          saveProgress(p);
          renderOrders();
        } else if (ev.type === 'serve_miss') {
          synth.playTrash();
          spawnWorldPop(ev.x, ev.z, zh() ? '点单不符!' : 'WRONG ORDER!', true);
        } else if (ev.type === 'order_expired') {
          synth.playAlarm();
          renderOrders();
        }
      }
    }

    // Blender continuous motor hum if any blender is running
    const anyBlending = game.tiles.some((t) => t.kind === 'blender' && t.blender?.running);
    synth.update(22, anyBlending && !modalOpen, anyBlending ? 0.75 : 0, 80);

    scene.render(game, dt, now * 0.001);
    renderWorldOverlays();

    if (now - lastHudSync > 120) {
      lastHudSync = now;
      renderHudNumbers();
      renderOrders();
    }

    if (game.shiftOver && !shiftModalShown) {
      shiftModalShown = true;
      const stars = game.score >= 450 ? '★★★' : game.score >= 220 ? '★★☆' : game.score >= 80 ? '★☆☆' : '☆☆☆';
      el('shift-stars').textContent = stars;
      el('s-val-score').textContent = String(game.score);
      el('s-val-cups').textContent = String(game.servedCount);
      el('s-val-codex').textContent = `${game.unlockedFamilies.length}/${atlas.groups.length}`;
      el('shift-modal').hidden = false;
      synth.playServeChime();
    }

    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
}

boot().catch((err) => {
  console.error(err);
});
