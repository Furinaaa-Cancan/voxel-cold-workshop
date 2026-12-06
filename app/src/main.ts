import './style.css';

import { loadAtlasIndex, searchFruits, thumbUrl } from './catalog/atlas.js';
import { BASE_LIQUIDS, decodeMixFromParams, simulateMix } from './simulation/engine.js';
import {
  buildShareableRecipeUrl,
  loadSavedCreations,
  renderCreationPostcard,
  saveCreationRecord,
  type PostcardTheme,
  type SavedCreationRecord,
} from './ui/creationCard.js';
import {
  blenderTextureKey,
  commandChefToTile,
  commandChefToWorldPoint,
  createKitchenGame,
  getFacingTile,
  getGroundHeight,
  interactAction,
  interactPrimary,
  setCrateFruit,
  sitOnBench,
  standUpFromBench,
  stepKitchen,
  throwHeldItem,
  triggerDash,
  triggerJump,
  type KitchenGameState,
  type KitchenTile,
} from './game/kitchenSim.js';
import { loadProgress, saveProgress } from './game/orders.js';
import { KitchenScene, type CameraMode } from './scene/kitchenScene.js';
import { FruitInspectorViewer } from './scene/fruitPreview.js';
import { WorkbenchSynth } from './audio/synth.js';
import { detectLocale } from './i18n/translations.js';
import { modelUrl } from './catalog/atlas.js';
import type { AtlasIndex, BaseLiquidId, Locale, MixConfig, SimulationResult, TextureSummary } from './types.js';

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
  // Default hero mode: Cozy Barista & Street Stroll ('free')!
  let mode: 'rush' | 'free' = 'free';
  const sharedMix = decodeMixFromParams(window.location.search, atlas);
  let initialCrates: [string, string, string, string] | undefined;
  if (sharedMix) {
    const picked = sharedMix.fruits.map((f) => f.id);
    const fallback = [
      'ST-01_florida_brilliance',
      'MG-01_tommy_atkins',
      'AV-01_hass',
      'BB-05_pink_lemonade',
    ];
    initialCrates = [0, 1, 2, 3].map((i) => picked[i] ?? fallback[i]!) as [string, string, string, string];
  }
  let game: KitchenGameState = createKitchenGame(atlas, mode, initialCrates, saved.unlockedFamilies);
  let activeCrateSlot = 0;
  let searchQuery = '';
  let famFilter = 'all';
  let hoveredTile: { x: number; z: number } | null = null;
  let inspectedFruitId = game.crateFruits[0];
  let inspector: FruitInspectorViewer | null = null;
  let onTitleScreen = !sharedMix;
  let photoMode = false;
  let cardTheme: PostcardTheme = 'cream';
  let savedCreations: SavedCreationRecord[] = loadSavedCreations();
  let creationCount = Math.max(1, saved.served + 1, savedCreations.length + 1);
  let activeCardData: { config: MixConfig; sim: SimulationResult; snapshotDataUrl: string } | null = null;

  const synth = new WorkbenchSynth();
  let soundOn = true;
  const unlockAudio = () => {
    if (soundOn && !synth.isEnabled()) synth.setEnabled(true);
  };

  const host = el('canvas-host');
  const scene = new KitchenScene(host, atlas);
  scene.buildRoom(game);
  scene.syncGalleryCups(savedCreations);
  scene.setTitleShowcase(onTitleScreen);
  document.body.classList.toggle('on-title', onTitleScreen);
  if (sharedMix) {
    el('title-overlay').hidden = true;
  }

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
    if (!pos.visible) return;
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

  function stationLabel(tile: KitchenTile): string {
    if (tile.kind === 'crate' && tile.crateSlot !== undefined) return fruitShortName(game.crateFruits[tile.crateSlot]);
    if (tile.kind === 'sink') return zh() ? '冲洗水池' : 'Rinse Sink';
    if (tile.kind === 'dispenser' && tile.baseId) return zh() ? BASE_LABEL[tile.baseId][1] : BASE_LABEL[tile.baseId][0];
    if (tile.kind === 'cups') return zh() ? '玻璃杯架' : 'Glass Cups';
    if (tile.kind === 'pass') return zh() ? '出餐传送带' : 'Serving Pass';
    if (tile.kind === 'trash') return zh() ? '垃圾桶' : 'Trash';
    if (tile.kind === 'blender') return zh() ? '搅拌机' : 'Blender';
    if (tile.kind === 'chop') return zh() ? '切果案板' : 'Chop Board';
    return '';
  }

  function cameraModeLabel(m: CameraMode): string {
    if (m === 'third') return zh() ? '第三人称' : '3rd Person';
    if (m === 'first') return zh() ? '第一人称' : '1st Person';
    return zh() ? '俯视' : 'Isometric';
  }

  function cycleCameraMode(): void {
    const order: CameraMode[] = ['iso', 'third', 'first'];
    const cur = scene.getCameraMode();
    const next = order[(order.indexOf(cur) + 1) % order.length]!;
    scene.setCameraMode(next, game.chef.facing);
    el('fp-crosshair').hidden = next !== 'first' || onTitleScreen;
    applyLocale();
  }

  function returnToTitle(): void {
    togglePhotoMode(false);
    el('settings-modal').hidden = true;
    el('crates-modal').hidden = true;
    el('creation-modal').hidden = true;
    el('shift-modal').hidden = true;
    onTitleScreen = true;
    el('fp-crosshair').hidden = true;
    document.body.classList.add('on-title');
    el('title-overlay').hidden = false;
    scene.setTitleShowcase(true);
  }

  function applyLocale(): void {
    document.documentElement.lang = zh() ? 'zh-CN' : 'en';
    document.title = zh() ? 'COOL Corner · 体素冷饮工坊' : 'COOL Corner · Voxel Cold Workshop';
    el('brand-title').innerHTML = 'COOL <em>Corner</em>';
    el('lbl-score').textContent = zh() ? '得分' : 'SCORE';
    el('lbl-combo').textContent = zh() ? '连击' : 'COMBO';
    el('lbl-timer').textContent = zh() ? '时间' : 'TIME';
    el('score-strip').hidden = mode === 'free';
    el('crates-btn').textContent = zh() ? '图鉴' : 'Atlas';
    el('card-btn').textContent = zh() ? '作品卡' : 'Card';
    el('hud-settings-btn').textContent = zh() ? '设置' : 'Settings';
    el('modal-title').textContent = zh() ? '456 水果 3D 图鉴' : '456 Fruit 3D Atlas';
    el('title-heading').textContent = zh() ? '街角冷饮工坊' : 'VOXEL COLD WORKSHOP';
    el('start-enter').textContent = zh() ? '进入' : 'Enter';
    el('start-settings').textContent = zh() ? '设置' : 'Settings';
    const moodNow = scene.getMood();
    const isDay = moodNow === 'day';
    document.body.classList.toggle('mood-golden', !isDay);
    el('settings-title').textContent = zh() ? '设置' : 'Settings';
    el('settings-close').textContent = zh() ? '完成' : 'Done';
    el('set-lbl-mood').textContent = zh() ? '光影' : 'Lighting';
    el('set-mood-btn').textContent =
      moodNow === 'day'
        ? (zh() ? '午后' : 'Daylight')
        : moodNow === 'twilight'
          ? (zh() ? '暮色' : 'Twilight')
          : (zh() ? '夕阳' : 'Sunset');
    el<HTMLInputElement>('set-time-range').value = String(Math.round(scene.getTimeOfDay() * 100));
    el('set-lbl-sound').textContent = zh() ? '声音' : 'Audio';
    el('set-sound-btn').textContent = zh() ? (soundOn ? '开' : '关') : soundOn ? 'On' : 'Off';
    el('set-sound-btn').classList.toggle('active', soundOn);
    el('set-lbl-lang').textContent = zh() ? '语言' : 'Language';
    el('set-lang-btn').textContent = zh() ? '中文' : 'English';
    el('set-lbl-mode').textContent = zh() ? '模式' : 'Mode';
    el('set-mode-btn').textContent = mode === 'free' ? (zh() ? '漫游调饮' : 'Cozy Barista') : (zh() ? '限时挑战' : 'Kitchen Rush');
    el('set-lbl-cam').textContent = zh() ? '视角' : 'Camera';
    el('set-cam-btn').textContent = cameraModeLabel(scene.getCameraMode());
    el('set-lbl-roof').textContent = zh() ? '屋顶' : 'Roof';
    el('set-roof-btn').textContent = scene.getFullRoof() ? (zh() ? '闭合' : 'Closed') : (zh() ? '开顶' : 'Open');
    el('set-roof-btn').classList.toggle('active', scene.getFullRoof());
    el('set-lbl-photo').textContent = zh() ? '摄影' : 'Photo';
    el('set-photo-btn').textContent = zh() ? '纯享街景' : 'Photo Mode';
    el('set-restart-btn').textContent = zh() ? '重置台面' : 'Reset Shop';
    el('set-home-btn').textContent = zh() ? '返回首页' : 'Title Screen';
    el('photo-snap').textContent = zh() ? '保存街景 PNG' : 'Save Photo PNG';
    el('photo-exit').textContent = zh() ? '退出 (P)' : 'Exit (P)';
    el('card-modal-title').textContent = zh() ? '我的街角特调作品卡' : 'My Signature Creation Card';
    el('lbl-card-title').textContent = zh() ? '作品命名' : 'Creation Title';
    el('lbl-card-author').textContent = zh() ? '创作者署名' : 'Creator Signature';
    el('card-download-btn').textContent = zh() ? '下载高清明信片 PNG' : 'Download Postcard PNG';
    el('card-copy-btn').textContent = zh() ? '复制作品分享链接' : 'Copy Shareable Link';
    el('card-reshoot-btn').textContent = zh() ? '换角度重拍' : 'Reshoot Angle';
    el('card-close').textContent = zh() ? '关闭 ×' : 'Close ×';
    el('insp-stock-btn').textContent = zh() ? `上架到货架 0${activeCrateSlot + 1}` : `Stock Crate 0${activeCrateSlot + 1}`;
    el('random-crates-btn').textContent = zh() ? '随机换货' : 'Random 4';
    el('crates-close').textContent = zh() ? '完成 ×' : 'Done ×';
    el<HTMLInputElement>('atlas-search').placeholder = zh()
      ? '搜索 456 款水果…'
      : 'Search 456 fruits…';
    el('shift-title').textContent = zh() ? '本轮营业结束' : 'Shift Complete';
    el('s-lbl-score').textContent = zh() ? '总得分' : 'SCORE';
    el('s-lbl-cups').textContent = zh() ? '出品杯数' : 'CUPS';
    el('s-lbl-codex').textContent = zh() ? '图鉴解锁' : 'CODEX';
    el('shift-retry').textContent = zh() ? '再来一局' : 'Play Again';
    el('shift-free').textContent = zh() ? '自由漫游' : 'Free Roam';
    renderOrders();
    renderCratesModal();
  }

  function renderOrders(): void {
    const bar = el('orders-bar');
    if (game.mode === 'free') {
      bar.innerHTML = '';
      return;
    }

    bar.innerHTML = game.orders
      .map((ord) => {
        const pct = Math.max(0, Math.min(100, (ord.timeLeft / ord.maxTime) * 100));
        const cls = pct < 28 ? 'low' : pct < 55 ? 'mid' : '';
        const imgs = ord.fruitIds.map((id) => `<img src="${thumbUrl(id)}" alt="${id}" />`).join('');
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

    const tile = getFacingTile(game);
    const hold = game.chef.holding;
    let hint = '';

    if (tile) {
      if (tile.kind === 'crate' && tile.crateSlot !== undefined && !hold) {
        hint = `${zh() ? '拿取' : 'Grab'} · ${fruitShortName(game.crateFruits[tile.crateSlot]!)}`;
      } else if (tile.kind === 'sink' && hold?.kind === 'whole_fruit') {
        hint = zh() ? '冲洗 [SPACE]' : 'Rinse [SPACE]';
      } else if (tile.kind === 'chop' && hold?.kind === 'whole_fruit' && !tile.item) {
        hint = zh() ? '放下切果 [SPACE]' : 'Place [SPACE]';
      } else if (tile.kind === 'chop' && tile.item?.kind === 'whole_fruit') {
        hint = zh() ? '切果 [E]' : 'Chop [E]';
      } else if (tile.kind === 'chop' && !hold && tile.item?.kind === 'chopped_fruit') {
        hint = zh() ? '端起 [SPACE]' : 'Pick Up [SPACE]';
      } else if (tile.kind === 'dispenser' && tile.baseId && !hold) {
        hint = `${zh() ? '接基底' : 'Pour'} · ${zh() ? BASE_LABEL[tile.baseId][1] : BASE_LABEL[tile.baseId][0]}`;
      } else if (tile.kind === 'blender' && tile.blender) {
        const b = tile.blender;
        if (hold?.kind === 'chopped_fruit') hint = zh() ? '投入果块 [SPACE]' : 'Add Fruit [SPACE]';
        else if (hold?.kind === 'base_pitcher') hint = zh() ? '倒入基底 [SPACE]' : 'Pour Base [SPACE]';
        else if (hold?.kind === 'cup_empty' && b.blendProgress >= 15) hint = zh() ? '装杯 [SPACE]' : 'Fill Cup [SPACE]';
        else if (b.fruits.length > 0 && !b.running && b.blendProgress === 0) hint = zh() ? '启动搅打 [E]' : 'Blend [E]';
        else if (b.running) hint = zh() ? '停机 [E]' : 'Stop [E]';
      } else if (tile.kind === 'cups' && !hold) {
        hint = zh() ? '取杯 [SPACE]' : 'Take Cup [SPACE]';
      } else if (tile.kind === 'pass' && hold?.kind === 'cup_filled') {
        hint = zh() ? '出餐 [SPACE]' : 'Serve [SPACE]';
      } else if (tile.kind === 'trash' && hold) {
        hint = zh() ? '丢弃 [SPACE]' : 'Trash [SPACE]';
      }
    } else if (game.chef.seated) {
      hint = zh() ? '起身 [E]' : 'Stand Up [E]';
    } else {
      const spot = scene.findNearbyInteractive(game);
      if (spot?.kind === 'cat') hint = zh() ? '抚摸橘猫 [E]' : 'Pet Cat [E]';
      else if (spot?.kind === 'bench') hint = zh() ? '坐下歇会儿 [E]' : 'Sit on Bench [E]';
      else if (spot?.kind === 'bike') hint = zh() ? '按响车铃 [E]' : 'Ring Bell [E]';
      else if (spot?.kind === 'guest') hint = zh() ? '举杯问候 [E]' : 'Say Cheers [E]';
    }
    const hintEl = el('action-hint');
    hintEl.textContent = hint;
    hintEl.hidden = !hint;
  }

  function triggerOutdoorInteraction(): boolean {
    if (game.chef.seated) {
      standUpFromBench(game);
      synth.playUiTick();
      return true;
    }
    const spot = scene.findNearbyInteractive(game);
    if (!spot) return false;
    if (spot.kind === 'cat') {
      scene.petCafeCat();
      synth.playCatPurr();
      spawnWorldPop(spot.x + game.width / 2, spot.z + game.height / 2, '♥');
      return true;
    }
    if (spot.kind === 'bench' && spot.seatY !== undefined && spot.facing !== undefined) {
      sitOnBench(game, spot.x, spot.z, spot.seatY, spot.facing);
      synth.playUiTick();
      return true;
    }
    if (spot.kind === 'bike') {
      synth.playBikeBell();
      spawnWorldPop(spot.x + game.width / 2, spot.z + game.height / 2, '♪');
      return true;
    }
    if (spot.kind === 'guest') {
      scene.greetNearbyGuest(game);
      synth.playJudge(true);
      spawnWorldPop(spot.x + game.width / 2, spot.z + game.height / 2, '♥');
      return true;
    }
    return false;
  }

  let lastOverlayHtml = '';
  function renderWorldOverlays(): void {
    const html: string[] = [];
    const facing = getFacingTile(game);

    for (const tile of game.tiles) {
      if (tile.kind === 'floor' || tile.kind === 'counter') continue;

      if (tile.kind === 'chop' && tile.item?.kind === 'whole_fruit' && tile.item.chopProgress > 0) {
        const pos = scene.projectTileTop(tile.x, tile.z, 1.55);
        if (!pos.visible) continue;
        html.push(`<div class="station-hud" style="left:${pos.x}px;top:${pos.y}px">
          <div class="station-hud-row"><span>${zh() ? '切果' : 'CHOP'}</span><span>${Math.round(tile.item.chopProgress)}%</span></div>
          <div class="mini-bar"><div class="mini-bar-fill" style="width:${tile.item.chopProgress}%"></div></div>
        </div>`);
        continue;
      }

      if (tile.kind === 'sink' && tile.item?.kind === 'whole_fruit') {
        const pos = scene.projectTileTop(tile.x, tile.z, 1.55);
        if (!pos.visible) continue;
        const pct = tile.item.rinsed ? 100 : Math.min(100, ((tile.rinseTimer ?? 0) / 1.3) * 100);
        html.push(`<div class="station-hud" style="left:${pos.x}px;top:${pos.y}px">
          <div class="station-hud-row"><span>${tile.item.rinsed ? '✓' : (zh() ? '冲洗' : 'RINSE')}</span></div>
          <div class="mini-bar"><div class="mini-bar-fill ${tile.item.rinsed ? 'ready' : ''}" style="width:${pct.toFixed(0)}%"></div></div>
        </div>`);
        continue;
      }

      if (tile.kind === 'blender' && tile.blender && (tile.blender.fruits.length > 0 || tile.blender.base)) {
        const b = tile.blender;
        const pos = scene.projectTileTop(tile.x, tile.z, 1.98);
        if (!pos.visible) continue;
        const warn = b.blendProgress >= 90 || b.overblended;
        const tex = blenderTextureKey(b.blendProgress);
        const label = b.overblended
          ? '⚠'
          : b.blendProgress >= 15
            ? zh() ? TEX_LABEL[tex][1] : TEX_LABEL[tex][0]
            : 'E';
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

      const isFaced = facing && facing.x === tile.x && facing.z === tile.z;
      const isHovered = hoveredTile && hoveredTile.x === tile.x && hoveredTile.z === tile.z;
      if (isFaced || isHovered) {
        const tag = stationLabel(tile);
        if (tag) {
          const pos = scene.projectTileTop(tile.x, tile.z, tile.kind === 'crate' ? 1.65 : 1.48);
          if (pos.visible) {
            html.push(`<div class="station-tag" style="left:${pos.x}px;top:${pos.y}px">${tag}</div>`);
          }
        }
      }
    }

    const nextHtml = html.join('');
    if (nextHtml !== lastOverlayHtml) {
      lastOverlayHtml = nextHtml;
      worldOverlay.innerHTML = nextHtml;
    }
  }

  function renderCratesModal(): void {
    el('codex-badge').textContent = zh()
      ? `图鉴已解锁 ${game.unlockedFamilies.length} / ${atlas.groups.length}`
      : `Codex ${game.unlockedFamilies.length} / ${atlas.groups.length}`;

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
        inspectFruit(picked);
      });
      b.addEventListener('dblclick', () => {
        const picked = b.dataset.pick!;
        stockFruitToActiveSlot(picked);
      });
    });

    renderInspectorInfo();
  }

  function ensureInspector(): void {
    if (!inspector) {
      inspector = new FruitInspectorViewer(el('inspector-canvas'));
    }
    inspector.resize();
    void inspector.showFruit(inspectedFruitId);
  }

  function inspectFruit(fruitId: string): void {
    inspectedFruitId = fruitId;
    renderInspectorInfo();
    if (inspector) void inspector.showFruit(fruitId);
  }

  function renderInspectorInfo(): void {
    const f = fruitMap.get(inspectedFruitId);
    if (!f) return;
    const fam = familyMap.get(f.family);
    el('insp-id').textContent = `${f.id.split('_')[0]} · ${zh() ? fam?.zh ?? f.family : fam?.en ?? f.family}`;
    el('insp-name').textContent = f.name;
    el('insp-sci').textContent = fam?.scientific ?? '';
    el('insp-note').textContent = f.note;
    el('insp-swatches').innerHTML = [...f.skin.slice(0, 2), ...f.flesh.slice(0, 2)]
      .map((c) => `<i style="background:${c}" title="${c}"></i>`)
      .join('');
    el('insp-stock-btn').textContent = zh()
      ? `上架到货架 0${activeCrateSlot + 1}`
      : `Stock Crate 0${activeCrateSlot + 1}`;
    const dl = el<HTMLAnchorElement>('insp-dl-btn');
    dl.href = modelUrl(f.id);
    dl.download = `${f.id}.glb`;
  }

  function stockFruitToActiveSlot(fruitId: string): void {
    setCrateFruit(game, activeCrateSlot, fruitId);
    scene.syncCrates(game.crateFruits);
    activeCrateSlot = (activeCrateSlot + 1) % 4;
    renderCratesModal();
    showToast(zh() ? `已上架「${fruitShortName(fruitId)}」` : `Stocked ${fruitShortName(fruitId)}`);
  }

  function enterGameFromTitle(nextMode: 'rush' | 'free'): void {
    unlockAudio();
    synth.playServeChime();
    onTitleScreen = false;
    const overlay = el('title-overlay');
    overlay.classList.add('leaving');
    scene.setTitleShowcase(false);
    restartGame(nextMode);
    window.setTimeout(() => {
      overlay.hidden = true;
      overlay.classList.remove('leaving');
      document.body.classList.remove('on-title');
    }, 460);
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

  // ==================== INPUTS ====================

  const keys = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (document.activeElement?.tagName === 'INPUT') return;
    if (onTitleScreen) {
      if (!el('settings-modal').hidden) {
        if (e.code === 'Escape') el('settings-modal').hidden = true;
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        enterGameFromTitle(mode);
      }
      return;
    }
    if (!el('settings-modal').hidden) {
      if (e.code === 'Escape') el('settings-modal').hidden = true;
      return;
    }
    if (!el('crates-modal').hidden) {
      if (e.code === 'Escape') el('crates-modal').hidden = true;
      return;
    }
    unlockAudio();
    keys.add(e.code);

    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) {
        const facing = getFacingTile(game);
        if (facing) {
          const evCountBefore = game.events.length;
          const holdBefore = game.chef.holding;
          interactPrimary(game, atlas);
          // If facing an idle counter with no interaction triggered, hop cleanly instead!
          if (game.events.length === evCountBefore && game.chef.holding === holdBefore) {
            triggerJump(game);
          }
        } else {
          triggerJump(game);
        }
      }
    } else if (e.code === 'KeyJ' || e.code === 'KeyC') {
      e.preventDefault();
      if (!e.repeat) triggerJump(game);
    } else if (e.code === 'KeyE' || e.code === 'KeyF') {
      e.preventDefault();
      if (!e.repeat) {
        const facing = getFacingTile(game);
        if (facing) {
          interactAction(game, atlas);
        } else {
          triggerOutdoorInteraction();
        }
      }
    } else if (e.code === 'KeyR') {
      e.preventDefault();
      if (!e.repeat) {
        scene.recenterCamera(game.chef.facing);
        synth.playUiTick();
      }
    } else if (e.code === 'KeyQ') {
      e.preventDefault();
      scene.setThrowPreview(true);
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      e.preventDefault();
      if (!e.repeat) triggerDash(game);
    } else if (e.code === 'KeyV') {
      e.preventDefault();
      if (!e.repeat) cycleCameraMode();
    } else if (e.code === 'KeyP') {
      e.preventDefault();
      if (!e.repeat) togglePhotoMode();
    } else if (e.code === 'Escape') {
      if (photoMode) togglePhotoMode(false);
      else if (!el('creation-modal').hidden) el('creation-modal').hidden = true;
      else el('settings-modal').hidden = false;
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'KeyQ') {
      scene.setThrowPreview(false);
      if (!onTitleScreen && el('crates-modal').hidden && el('creation-modal').hidden) {
        throwHeldItem(game);
      }
    }
  });

  // Prevent stuck movement keys if window loses focus while walking
  window.addEventListener('blur', () => {
    keys.clear();
  });

  // Smooth 360-degree left/right drag-to-orbit + universal indoor/outdoor click-to-walk & quick right-click throw!
  let dragging = false;
  let dragButton = 0;
  let dragMoved = false;
  let lastPtrX = 0;
  let lastPtrY = 0;

  host.addEventListener('pointerdown', (e) => {
    if (
      !el('settings-modal').hidden ||
      !el('crates-modal').hidden ||
      !el('shift-modal').hidden ||
      !el('creation-modal').hidden ||
      onTitleScreen
    ) {
      return;
    }
    unlockAudio();
    if (e.button !== 0 && e.button !== 2) return;
    dragging = true;
    dragButton = e.button;
    dragMoved = false;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
  });

  window.addEventListener('pointermove', (e) => {
    if (onTitleScreen) {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      scene.setTitleParallax(nx, ny);
      return;
    }
    if (dragging) {
      const dx = e.clientX - lastPtrX;
      const dy = e.clientY - lastPtrY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragMoved = true;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
      const isFP = scene.getCameraMode() === 'first';
      scene.rotateCamera(-dx * 0.0056, (isFP ? -dy : dy) * 0.0044);
      return;
    }
    hoveredTile = scene.pickTileAt(e.clientX, e.clientY);
    const isStation =
      hoveredTile &&
      game.tiles[hoveredTile.z * game.width + hoveredTile.x]?.kind !== 'floor';
    scene.setHoveredTile(isStation ? hoveredTile : null);
  });

  window.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    if (dragMoved) return;
    if (dragButton === 2) {
      const hit = scene.pickTileAt(e.clientX, e.clientY);
      if (hit && scene.getCameraMode() !== 'first') {
        game.chef.facing = Math.atan2(hit.x + 0.5 - game.chef.x, hit.z + 0.5 - game.chef.z);
      }
      throwHeldItem(game);
      return;
    }
    if (scene.getCameraMode() === 'first') {
      interactPrimary(game, atlas);
      return;
    }
    const target = scene.pickWorldTargetAt(e.clientX, e.clientY);
    if (!target) return;
    if (target.kind === 'tile') {
      commandChefToTile(game, target.x, target.z);
    } else {
      commandChefToWorldPoint(game, target.wx, target.wz);
    }
  });

  host.addEventListener('contextmenu', (e) => e.preventDefault());
  host.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      scene.adjustZoom(e.deltaY * 0.0006);
    },
    { passive: false },
  );

  function togglePhotoMode(force?: boolean): void {
    photoMode = force !== undefined ? force : !photoMode;
    document.body.classList.toggle('photo-mode', photoMode);
    el('photo-bar').hidden = !photoMode;
  }

  function renderSavedGalleryStrip(): void {
    const wrap = el('saved-gallery-wrap');
    const strip = el('saved-gallery-strip');
    if (savedCreations.length === 0) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    strip.innerHTML = savedCreations
      .slice(0, 8)
      .map(
        (rec, idx) => `
      <button type="button" class="gallery-chip" data-idx="${idx}">
        <span class="gallery-dots">${rec.colors.slice(0, 3).map((c) => `<i style="background:${c}"></i>`).join('')}</span>
        <strong>${rec.title}</strong>
        <small>NO.${String(rec.no).padStart(3, '0')}</small>
      </button>`,
      )
      .join('');
    strip.querySelectorAll<HTMLButtonElement>('.gallery-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rec = savedCreations[Number(btn.dataset.idx)];
        if (!rec) return;
        const sim = simulateMix(atlas, rec.config);
        activeCardData = {
          config: rec.config,
          sim,
          snapshotDataUrl: activeCardData?.snapshotDataUrl ?? scene.captureSnapshot(),
        };
        creationCount = rec.no;
        el<HTMLInputElement>('card-title-input').value = rec.title;
        if (rec.author) el<HTMLInputElement>('card-author-input').value = rec.author;
        void refreshPostcardCanvas();
      });
    });
  }

  async function refreshPostcardCanvas(): Promise<void> {
    if (!activeCardData) return;
    const canvas = el<HTMLCanvasElement>('postcard-canvas');
    const titleVal = el<HTMLInputElement>('card-title-input').value;
    const authorVal = el<HTMLInputElement>('card-author-input').value;
    await renderCreationPostcard(canvas, {
      atlas,
      config: activeCardData.config,
      sim: activeCardData.sim,
      locale,
      snapshotDataUrl: activeCardData.snapshotDataUrl,
      customTitle: titleVal,
      author: authorVal,
      creationNo: creationCount,
      theme: cardTheme,
    });
  }

  async function openCreationStudio(explicitConfig?: MixConfig, explicitSim?: SimulationResult): Promise<void> {
    let config = explicitConfig;
    let sim = explicitSim;
    if (!config || !sim) {
      if (game.chef.holding?.kind === 'cup_filled') {
        config = game.chef.holding.config;
        sim = game.chef.holding.sim;
      } else if (game.lastServed) {
        config = game.lastServed.config;
        sim = game.lastServed.sim;
      } else {
        config = {
          fruits: [
            { id: game.crateFruits[0], parts: 2 },
            { id: game.crateFruits[1], parts: 1 },
          ],
          base: 'milk',
          ice: 35,
          blend: 74,
        };
        sim = simulateMix(atlas, config);
      }
    }
    const snapshotDataUrl = scene.captureSnapshot();
    activeCardData = { config, sim, snapshotDataUrl };
    el<HTMLInputElement>('card-title-input').value = zh() ? sim.titleZh : sim.titleEn;
    el('creation-modal').hidden = false;
    renderSavedGalleryStrip();
    await refreshPostcardCanvas();
  }

  el('card-theme-bar').querySelectorAll<HTMLButtonElement>('.theme-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      cardTheme = (btn.dataset.theme as PostcardTheme) ?? 'cream';
      el('card-theme-bar')
        .querySelectorAll('.theme-pill')
        .forEach((b) => b.classList.toggle('active', b === btn));
      void refreshPostcardCanvas();
    });
  });

  el('card-btn').addEventListener('click', () => {
    unlockAudio();
    void openCreationStudio();
  });

  el('hud-settings-btn').addEventListener('click', () => {
    unlockAudio();
    el('settings-modal').hidden = false;
  });

  el('action-hint').addEventListener('click', () => {
    unlockAudio();
    const txt = el('action-hint').textContent ?? '';
    if (txt.includes('[E]')) {
      const facing = getFacingTile(game);
      if (facing) interactAction(game, atlas);
      else triggerOutdoorInteraction();
    } else {
      interactPrimary(game, atlas);
    }
  });

  el('photo-exit').addEventListener('click', () => togglePhotoMode(false));
  el('photo-snap').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = scene.captureSnapshot();
    a.download = `cool-corner-${Date.now()}.png`;
    a.click();
    showToast(zh() ? '已保存高清街景照片！' : 'Saved 3D street photo!');
  });

  el('card-close').addEventListener('click', () => {
    el('creation-modal').hidden = true;
  });
  el('card-reshoot-btn').addEventListener('click', () => {
    el('creation-modal').hidden = true;
    showToast(zh() ? '调好镜头后点击「作品卡」即可重拍' : 'Frame your shot and click Card to reshoot');
  });
  el<HTMLInputElement>('card-title-input').addEventListener('input', () => {
    void refreshPostcardCanvas();
  });
  el<HTMLInputElement>('card-author-input').addEventListener('input', () => {
    void refreshPostcardCanvas();
  });
  el('card-download-btn').addEventListener('click', () => {
    const canvas = el<HTMLCanvasElement>('postcard-canvas');
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `cool-corner-creation-${String(creationCount).padStart(3, '0')}.png`;
    a.click();
    showToast(zh() ? '作品明信片已下载！' : 'Postcard PNG downloaded!');
  });
  el('card-copy-btn').addEventListener('click', async () => {
    if (!activeCardData) return;
    const url = buildShareableRecipeUrl(activeCardData.config, atlas, locale);
    try {
      await navigator.clipboard.writeText(url);
      showToast(zh() ? '分享链接已复制，发给朋友即可复刻！' : 'Shareable recipe link copied!');
    } catch {
      showToast(url);
    }
  });

  el('start-enter').addEventListener('click', () => enterGameFromTitle(mode));
  el('start-settings').addEventListener('click', () => {
    unlockAudio();
    synth.playUiTick();
    el('settings-modal').hidden = false;
  });
  el('settings-close').addEventListener('click', () => {
    synth.playUiTick();
    el('settings-modal').hidden = true;
  });
  el('settings-modal').addEventListener('click', (ev) => {
    if (ev.target === el('settings-modal')) el('settings-modal').hidden = true;
  });
  el('set-mood-btn').addEventListener('click', () => {
    unlockAudio();
    synth.playUiTick();
    const cur = scene.getMood();
    scene.setMood(cur === 'golden' ? 'twilight' : cur === 'twilight' ? 'day' : 'golden');
    applyLocale();
  });
  el<HTMLInputElement>('set-time-range').addEventListener('input', (ev) => {
    unlockAudio();
    const val = Number((ev.target as HTMLInputElement).value) / 100;
    scene.setTimeOfDay(val);
    applyLocale();
  });
  el('set-sound-btn').addEventListener('click', () => {
    soundOn = !soundOn;
    synth.setEnabled(soundOn);
    applyLocale();
  });
  el('set-lang-btn').addEventListener('click', () => {
    locale = zh() ? 'en' : 'zh';
    try {
      window.localStorage?.setItem('vcw-lang', locale);
    } catch {}
    applyLocale();
  });
  el('set-mode-btn').addEventListener('click', () => {
    const next = mode === 'free' ? 'rush' : 'free';
    if (onTitleScreen) {
      mode = next;
      applyLocale();
    } else {
      restartGame(next);
    }
  });
  el('set-cam-btn').addEventListener('click', () => {
    unlockAudio();
    cycleCameraMode();
  });
  el('set-roof-btn').addEventListener('click', () => {
    scene.setFullRoof(!scene.getFullRoof());
    applyLocale();
  });
  el('set-photo-btn').addEventListener('click', () => {
    el('settings-modal').hidden = true;
    togglePhotoMode(true);
  });
  el('set-restart-btn').addEventListener('click', () => {
    el('settings-modal').hidden = true;
    restartGame(mode);
  });
  el('set-home-btn').addEventListener('click', () => {
    returnToTitle();
  });

  el('crates-btn').addEventListener('click', () => {
    el('crates-modal').hidden = false;
    renderCratesModal();
    ensureInspector();
  });
  el('insp-stock-btn').addEventListener('click', () => stockFruitToActiveSlot(inspectedFruitId));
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

  el('shift-retry').addEventListener('click', () => restartGame('rush'));
  el('shift-free').addEventListener('click', () => restartGame('free'));
  window.addEventListener('resize', () => scene.resize());

  applyLocale();

  // If opened from a friend's shared creation link, preview their postcard right away!
  if (sharedMix) {
    const sharedSim = simulateMix(atlas, sharedMix);
    window.setTimeout(() => {
      void openCreationStudio(sharedMix, sharedSim);
    }, 450);
  }

  // ==================== MAIN LOOP ====================
  let lastNow = performance.now();
  let lastHudSync = 0;
  let wasOutsideShop = false;
  let lastDoorChimeAt = 0;

  function tick(now: number): void {
    const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;

    const modalOpen =
      onTitleScreen ||
      !el('settings-modal').hidden ||
      !el('crates-modal').hidden ||
      !el('shift-modal').hidden ||
      !el('creation-modal').hidden;
    if (!modalOpen && !game.shiftOver) {
      let forwardInput = 0;
      let rightInput = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) rightInput -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) rightInput += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) forwardInput += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) forwardInput -= 1;

      // Camera-relative movement works seamlessly across 360° Iso, 3rd-Person, and 1st-Person!
      const yaw = scene.getCameraYaw();
      const fwdX = Math.sin(yaw);
      const fwdZ = Math.cos(yaw);
      const rgtX = -Math.cos(yaw);
      const rgtZ = Math.sin(yaw);
      const moveX = fwdX * forwardInput + rgtX * rightInput;
      const moveZ = fwdZ * forwardInput + rgtZ * rightInput;
      const holdingChop = keys.has('KeyE') || keys.has('KeyF');

      stepKitchen(game, atlas, dt, {
        moveX,
        moveZ,
        holdingChop,
        lockFacing: scene.getCameraMode() === 'first' ? yaw : undefined,
      });
    }

    if (game.events.length > 0) {
      const evs = game.events.splice(0, game.events.length);
      scene.consumeEvents(evs);
      for (const ev of evs) {
        if (ev.type === 'pickup' || ev.type === 'throw') synth.playPickup();
        else if (ev.type === 'place' || ev.type === 'land') synth.playPlace();
        else if (ev.type === 'dash') synth.playDash();
        else if (ev.type === 'jump') synth.playJump();
        else if (ev.type === 'chef_land') synth.playLand(!!ev.shake);
        else if (ev.type === 'footstep') {
          const gy = getGroundHeight(ev.x - game.width / 2, ev.z - game.height / 2);
          synth.playFootstep(gy < -0.05);
        } else if (ev.type === 'chop') synth.playSlice(Math.floor(Math.random() * 3));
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
          if (ev.label === 'CLEARED') {
            spawnWorldPop(ev.x, ev.z, zh() ? '已清空搅拌机' : 'CLEARED!');
          }
        } else if (ev.type === 'hint') {
          synth.playPlace();
          const msgMap: Record<string, [string, string]> = {
            CHOP_FIRST: ['Chop fruit first!', '先去切案切块!'],
            ADD_FRUIT_FIRST: ['Add chopped fruit!', '先放切好的果块!'],
            BLEND_FIRST: ['Blend first (E)!', '先按 E 搅打!'],
            BLENDER_FULL: ['Blender full (max 3)!', '最多混搭 3 种水果!'],
            CLEAR_BLENDER: ['Empty overblended jar!', '先清空过打的搅拌机!'],
          };
          const pair = msgMap[ev.label ?? ''];
          if (pair) spawnWorldPop(ev.x, ev.z, zh() ? pair[1] : pair[0], true);
        } else if (ev.type === 'serve_ok') {
          synth.playComboServe(ev.combo ?? 1);
          spawnWorldPop(ev.x, ev.z, ev.label ?? '★');
          const p = loadProgress();
          p.coins += Math.round((ev.score ?? 50) * 0.5);
          p.served += 1;
          creationCount = p.served;
          p.unlockedFamilies = [...game.unlockedFamilies];
          saveProgress(p);
          renderOrders();
          // Archive this handcrafted creation & place a live 3D voxel trophy cup on the window bar!
          if (game.lastServed) {
            const served = game.lastServed;
            savedCreations = saveCreationRecord({
              id: `c-${Date.now()}`,
              no: creationCount,
              title: zh() ? served.sim.titleZh : served.sim.titleEn,
              author: el<HTMLInputElement>('card-author-input').value.trim(),
              config: served.config,
              colors: served.sim.colors,
              garnishColor: served.sim.garnishColor,
              createdAt: Date.now(),
            });
            scene.syncGalleryCups(savedCreations);
            if (game.mode === 'free') {
              window.setTimeout(() => {
                if (el('creation-modal').hidden) {
                  void openCreationStudio(served.config, served.sim);
                }
              }, 850);
            }
          }
        } else if (ev.type === 'serve_miss') {
          synth.playTrash();
          spawnWorldPop(ev.x, ev.z, zh() ? '点单不符!' : 'WRONG ORDER!', true);
        } else if (ev.type === 'order_expired') {
          synth.playAlarm();
          renderOrders();
        }
      }
    }

    const anyBlending = game.tiles.some((t) => t.kind === 'blender' && t.blender?.running);
    synth.update(22, anyBlending && !modalOpen && !document.hidden, anyBlending ? 0.75 : 0, 80);
    const chefWorldX = game.chef.x - game.width / 2;
    const chefWorldZ = game.chef.z - game.height / 2;
    const isOutsideNow = chefWorldZ > 4.45 || chefWorldX < -7.5;
    if (!onTitleScreen && isOutsideNow !== wasOutsideShop) {
      wasOutsideShop = isOutsideNow;
      if (now - lastDoorChimeAt > 1400) {
        lastDoorChimeAt = now;
        synth.playDoorChime();
      }
    }
    const fountainDist = Math.hypot(chefWorldX - 1.2, chefWorldZ - 15.2);
    const fountainProximity = Math.max(0, 1 - fountainDist / 9.5);
    if (!document.hidden) synth.stepAmbience(dt, isOutsideNow ? 1 : 0, fountainProximity);

    const liveRes = scene.render(game, dt, now * 0.001);
    if (liveRes.birdStartled && !onTitleScreen) {
      synth.playBirdChirp();
    }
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
