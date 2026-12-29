import { kitchenKnife } from './ui/kitchenKnife.js';
import { handcraft } from './ui/handcraft.js';
import { bookletReader } from './ui/bookletReader.js';
import './style.css';

import { loadAtlasIndex, searchFruits, thumbUrl } from './catalog/atlas.js';
import { decodeMixFromParams, simulateMix } from './simulation/engine.js';
import {
  buildShareableRecipeUrl,
  loadSavedBooklets,
  renderBookletPage,
  renderFullBookletScroll,
  saveBookletRecord,
  saveBookletPhotos,
  loadBookletPhotos,
  type BookletTheme,
  type CraftStepKind,
  type ProcessStepPhoto,
  type SavedBookletRecord,
} from './ui/craftBooklet.js';
import {
  MAX_FRAME_TIME,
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
  let game: KitchenGameState = createKitchenGame(atlas, 'free', initialCrates, saved.unlockedFamilies);
  let activeCrateSlot = 0;
  let searchQuery = '';
  let famFilter = 'all';
  let hoveredTile: { x: number; z: number } | null = null;
  let inspectedFruitId = game.crateFruits[0];
  let inspector: FruitInspectorViewer | null = null;
  let onTitleScreen = !sharedMix;
  let photoMode = false;
  let bookletTheme: BookletTheme = 'cream';
  let savedBooklets: SavedBookletRecord[] = loadSavedBooklets();
  let issueCount = Math.max(1, saved.served + 1, savedBooklets.length + 1);
  // Real-time automatic making-of film roll capturing candid 3D frames as you craft!
  let craftSteps: ProcessStepPhoto[] = [];
  let activeBooklet: {
    config: MixConfig;
    sim: SimulationResult;
    heroSnapshot: string;
    steps: ProcessStepPhoto[];
    createdAt?:number;
    record?:SavedBookletRecord;
  } | null = null;
  let latestBook: {record:SavedBookletRecord;heroSnapshot:string;steps:ProcessStepPhoto[]}|null=null;
  let galleryRequest=0;

  const synth = new WorkbenchSynth();
  const reader=bookletReader(el('postcard-canvas'),currentBookletOptions,()=>synth.playPageTurn());
  synth.prepare();
  let soundOn = true;
  const unlockAudio = () => {
    if (soundOn && !synth.isEnabled()) synth.setEnabled(true);
  };
  // Direct links can bypass the title button. Resume audio on a real gesture.
  document.addEventListener('click',unlockAudio,{once:true,capture:true});

  const host = el('canvas-host');
  const scene = new KitchenScene(host, atlas);
  scene.buildRoom(game);
  scene.syncGalleryCups(savedBooklets);
  scene.setTitleShowcase(onTitleScreen);
  document.body.classList.toggle('on-title', onTitleScreen);
  if (sharedMix) {
    el('title-overlay').hidden = true;
  }

  const knife = kitchenKnife(scene, host, atlas, () => locale, (material, strength) => synth.playKnifeContact(material,strength), () => synth.playPlace(), (n,photo) => {
    recordCraftStep('slice','切丁装盘','Diced fruit',`从案板上挑了 ${n} 颗果丁装盘`,`Selected ${n} fruit cube${n===1?'':'s'} for the plate`,undefined,photo);
    craft.plate();
    synth.playPlace();
  });
  const craft=handcraft(scene,atlas,knife,synth,zh,stationLabel,recordCraftStep,showToast,
    ()=>{ restartGame();craft.start(game); },
    reshoot=>{
      if(!latestBook) return;
      if(reshoot) {
        latestBook.heroSnapshot=scene.captureCraftFrame(1152,1.225);
        void saveBookletPhotos(latestBook.record.id,latestBook.heroSnapshot,latestBook.steps);
        synth.playUiTick();
      }
      void showSavedBook(latestBook.record);
    });
  const worldOverlay = el('world-overlay');
  const floatPops = el('float-pops');
  let toastTimer: number | undefined;

  function formatClockStamp(): string {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  /** Silently captures a candid 3D snapshot at each real step of your drink-making process! */
  function recordCraftStep(
    step: CraftStepKind,
    labelZh: string,
    labelEn: string,
    detailZh: string,
    detailEn: string,
    fruitId?: string,
    snapshot?: string,
  ): void {
    const snap = snapshot ?? scene.captureSnapshot();
    const entry: ProcessStepPhoto = {
      step,
      labelZh,
      labelEn,
      detailZh,
      detailEn,
      timeStr: formatClockStamp(),
      snapshotUrl: snap,
      fruitId,
    };
    const existingIdx = craftSteps.findIndex((s) => s.step === step);
    if (existingIdx >= 0) {
      craftSteps[existingIdx] = entry;
    } else {
      craftSteps.push(entry);
    }
    updateZineButtonLabel();
    if(craft.active()) craft.showPhoto(entry,existingIdx<0 ? craftSteps.length-1 : existingIdx);
    const btn = el('card-btn');
    btn.classList.remove('pulse-capture');
    void (btn as HTMLElement).offsetWidth;
    btn.classList.add('pulse-capture');
  }

  function updateZineButtonLabel(): void {
    const base = zh() ? '小册子' : 'Zine';
    el('card-btn').textContent = craftSteps.length > 0 ? `${base} · ${craftSteps.length}` : base;
  }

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
    craft.end();
    togglePhotoMode(false);
    el('settings-modal').hidden = true;
    el('crates-modal').hidden = true;
    closeBook();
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
    el('crates-btn').textContent = zh() ? '图鉴' : 'Atlas';
    updateZineButtonLabel();
    el('hud-settings-btn').textContent = zh() ? '设置' : 'Settings';
    el('modal-title').textContent = zh() ? '456 水果 3D 图鉴' : '456 Fruit 3D Atlas';
    el('title-heading').textContent = zh() ? '街角冷饮工坊' : 'VOXEL COLD WORKSHOP';
    el('start-board').textContent = zh() ? '切水果' : 'Cut fruit';
    el('start-make').textContent = zh() ? '亲手做一杯' : 'Make a drink';
    el('make-btn').textContent = zh() ? '做一杯' : 'Make a drink';
    el('start-enter').textContent = zh() ? '自由逛店' : 'Explore';
    el('start-pair').textContent = zh() ? '给照片做配卡' : 'Make a Drink Card';
    el<HTMLAnchorElement>('start-pair').href = `./drink-card.html?lang=${locale}`;
    el('pair-from-booklet').textContent = zh() ? '用这杯做配卡' : 'Make a Card With This Drink';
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
    el('card-eyebrow').textContent = zh() ? 'CRAFT PROCESS ZINE · 4 页手作过程小册子' : 'CRAFT PROCESS ZINE · 4-PAGE MAKING-OF BOOKLET';
    el('card-modal-title').textContent = zh() ? '我的街角手作小册子' : 'My Craft Process Booklet';
    el('tab-p0').textContent = zh() ? '封面' : 'Cover';
    el('tab-p1').textContent = zh() ? '原料志' : 'Specimens';
    el('tab-p2').textContent = zh() ? '制作手账' : 'Process';
    el('tab-p3').textContent = zh() ? '封底' : 'Colophon';
    el('lbl-card-theme').textContent = zh() ? '纸张质感' : 'Paper Stock';
    el('lbl-card-title').textContent = zh() ? '小册子命名' : 'Booklet Title';
    el('lbl-card-author').textContent = zh() ? '制作人署名' : 'Crafted By';
    el('lbl-card-note').textContent = zh() ? '今日手记' : 'Barista Note';
    el<HTMLInputElement>('card-note-input').placeholder = zh()
      ? '写一句此刻的心情，印进小册子…'
      : 'Write a short moment note for this issue…';
    el('card-download-full-btn').textContent = zh() ? '保存完整小册子 PNG' : 'Save Full Zine PNG';
    el('card-download-btn').textContent = zh() ? '仅保存当前页 PNG' : 'Save Current Page PNG';
    el('card-copy-btn').textContent = zh() ? '复制 3D 复刻链接' : 'Copy 3D Recipe Link';
    el('card-reshoot-btn').textContent = zh() ? '换角度重拍封面' : 'Reshoot Cover Shot';
    el('lbl-saved-gallery').textContent = zh() ? 'BOOKSHELF · 我的小册子书架' : 'BOOKSHELF · MY BOUND ZINES';
    el('card-close').textContent = zh() ? '关闭 ×' : 'Close ×';
    el('insp-stock-btn').textContent = zh() ? `上架到货架 0${activeCrateSlot + 1}` : `Stock Crate 0${activeCrateSlot + 1}`;
    el('random-crates-btn').textContent = zh() ? '随机换货' : 'Random 4';
    el('crates-close').textContent = zh() ? '完成 ×' : 'Done ×';
    el<HTMLInputElement>('atlas-search').placeholder = zh()
      ? '搜索 456 款水果…'
      : 'Search 456 fruits…';
    renderCratesModal();
  }

  function renderHudNumbers(): void {
    if (knife.active()) { knife.renderHint(); return; }
    if(craft.active()) return;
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
      } else if (tile.kind === 'chop' && !hold && tile.item?.kind !== 'chopped_fruit') {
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

  function enterGameFromTitle(): void {
    unlockAudio();
    synth.playServeChime();
    onTitleScreen = false;
    const overlay = el('title-overlay');
    overlay.classList.add('leaving');
    scene.setTitleShowcase(false);
    restartGame();
    window.setTimeout(() => {
      overlay.hidden = true;
      overlay.classList.remove('leaving');
      document.body.classList.remove('on-title');
    }, 460);
  }

  function restartGame(): void {
    craft.end();
    craftSteps = [];
    el<HTMLInputElement>('card-note-input').value='';
    game = createKitchenGame(atlas, 'free', game.crateFruits, game.unlockedFamilies);
    applyLocale();
    renderHudNumbers();
  }

  // ==================== INPUTS ====================

  const keys = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (knife.active()) { knife.key(e); return; }
    if (document.activeElement?.tagName === 'INPUT') return;
    if (onTitleScreen) {
      if (!el('settings-modal').hidden) {
        if (e.code === 'Escape') el('settings-modal').hidden = true;
        return;
      }
      if ((e.target as HTMLElement)?.closest('a, button')) return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        beginDrink();
      }
      return;
    }
    if (!el('creation-modal').hidden) {
      if (e.code === 'Escape') closeBook();
      else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        e.preventDefault();
        reader.step(e.code==='ArrowLeft'?-1:1);
        if((e.target as HTMLElement)?.closest('.pager-tab')) el('tab-p'+reader.page).focus();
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
    if(craft.active()) {
      if(e.code==='Escape') craft.end();
      else if(e.code==='Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        if(!e.repeat) craft.press(-1,innerWidth/2,innerHeight/2);
      } else if(/^Digit[1-4]$/.test(e.code)) craft.choose(Number(e.code.slice(-1))-1);
      return;
    }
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
      else if (!el('creation-modal').hidden) closeBook();
      else el('settings-modal').hidden = false;
    }
  });

  window.addEventListener('keyup', (e) => {
    const pressed = keys.delete(e.code);
    if(craft.active()) {if(e.code==='Space') craft.release(false,-1);return;}
    if (knife.active()) return;
    if (pressed && e.code === 'KeyQ') {
      scene.setThrowPreview(false);
      if (!onTitleScreen && el('settings-modal').hidden && el('crates-modal').hidden && el('creation-modal').hidden) {
        throwHeldItem(game);
      }
    }
  });

  // A slow orbit can span dozens of events without a single large pointer delta.
  let drag: { id: number; button: number; x: number; y: number; orbit: boolean } | null = null;
  const dragSlop = (e: PointerEvent) => e.pointerType === 'touch' ? 9 : 5;
  const stick = el('walk-stick');
  let stickPointer: number | null = null;
  let stickX = 0, stickY = 0;
  function moveStick(e: PointerEvent): void {
    if (e.pointerId !== stickPointer) return;
    const rect = stick.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;
    const radius = Math.hypot(x, y);
    const strength = Math.max(0, Math.min(1, (radius - 5) / 23));
    stickX = strength * x / (radius || 1);
    stickY = strength * y / (radius || 1);
    stick.style.setProperty('--x', stickX * 28 + 'px');
    stick.style.setProperty('--y', stickY * 28 + 'px');
  }
  function resetStick(): void {
    stickPointer = null;
    stickX = stickY = 0;
    stick.style.removeProperty('--x');
    stick.style.removeProperty('--y');
  }
  stick.addEventListener('pointerdown', e => {
    if (stickPointer !== null) return;
    stickPointer = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    moveStick(e);
  });
  stick.addEventListener('pointermove', moveStick);
  stick.addEventListener('lostpointercapture', e => {
    if (e.pointerId === stickPointer) resetStick();
  });

  function resetControls(): void {
    drag = null;
    resetStick();
    keys.clear();
    scene.setThrowPreview(false);
  }

  window.addEventListener('pointercancel', (e) => {
    if (e.pointerId === stickPointer) {
      resetStick();
      return;
    }
    if (e.pointerId === drag?.id) drag = null;
    knife.cancel();
    craft.release(true, e.pointerId);
  });
  window.addEventListener('blur', () => {
    knife.cancel();
    craft.release();
    resetControls();
  });

  host.addEventListener('pointerdown', (e) => {
    if (knife.active()) { unlockAudio(); knife.pointerDown(e); return; }
    if (
      !el('settings-modal').hidden ||
      !el('crates-modal').hidden ||
      !el('creation-modal').hidden ||
      onTitleScreen
    ) {
      return;
    }
    unlockAudio();
    if(craft.active()) {
      if(e.button===0) {
        e.preventDefault();host.setPointerCapture(e.pointerId);
        craft.press(e.pointerId,e.clientX,e.clientY);
      }
      return;
    }
    if (drag || (e.button !== 0 && e.button !== 2)) return;
    drag = { id: e.pointerId, button: e.button, x: e.clientX, y: e.clientY, orbit: false };
  });

  window.addEventListener('pointermove', (e) => {
    if (knife.active()) { knife.pointerMove(e); return; }
    if(craft.active()) {craft.move(e);return;}
    if (e.pointerId === stickPointer) return;
    if (onTitleScreen) {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      scene.setTitleParallax(nx, ny);
      return;
    }
    if (drag) {
      if (e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.orbit && Math.hypot(dx, dy) < dragSlop(e)) return;
      drag.orbit = true;
      drag.x = e.clientX;
      drag.y = e.clientY;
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
    if (knife.active()) { knife.pointerUp(e); return; }
    if(craft.active()) {craft.release(false,e.pointerId);return;}
    if (!drag || e.pointerId !== drag.id) return;
    const gesture = drag;
    drag = null;
    if (gesture.orbit || Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) >= dragSlop(e)) return;
    if (gesture.button === 2) {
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
    if (!game.chef.path.length) {
      showToast(zh() ? '这里走不到，请点旁边的空地' : 'Path blocked. Try a nearby open spot.');
    }
  });

  host.addEventListener('contextmenu', (e) => e.preventDefault());
  host.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (knife.active()) knife.wheel(e.deltaY,e.shiftKey);
      else if(!craft.active()) scene.adjustZoom(e.deltaY * 0.0006);
    },
    { passive: false },
  );

  function togglePhotoMode(force?: boolean): void {
    resetControls();
    photoMode = force !== undefined ? force : !photoMode;
    document.body.classList.toggle('photo-mode', photoMode);
    el('photo-bar').hidden = !photoMode;
  }

  function closeBook() {
    galleryRequest++;
    reader.close();
    el('creation-modal').hidden=true;
  }

  function setPaper(theme:BookletTheme) {
    bookletTheme=theme;
    el('card-theme-bar').querySelectorAll<HTMLButtonElement>('.theme-pill').forEach(btn=>{
      const selected=btn.dataset.theme===theme;
      btn.classList.toggle('active',selected);
      btn.setAttribute('aria-pressed',String(selected));
    });
  }

  async function showSavedBook(rec:SavedBookletRecord) {
    const request=++galleryRequest;
    const photos=latestBook?.record.id===rec.id ? latestBook : await loadBookletPhotos(rec.id);
    if(request!==galleryRequest) return;
    activeBooklet={config:rec.config,sim:simulateMix(atlas,rec.config),createdAt:rec.createdAt,
      heroSnapshot:photos?.heroSnapshot??'',steps:photos?.steps??[],record:rec};
    el('card-reshoot-btn').hidden=craft.stage()!=='finish'||latestBook?.record.id!==rec.id;
    issueCount=rec.no;
    el<HTMLInputElement>('card-title-input').value=rec.title;
    el<HTMLInputElement>('card-author-input').value=rec.author;
    el<HTMLInputElement>('card-note-input').value=rec.note;
    setPaper(rec.theme);
    const opening=el('creation-modal').hidden;
    el('creation-modal').hidden=false;
    if(opening) renderSavedBookletShelf();
    reader.refresh(opening?0:reader.page);
  }

  function renderSavedBookletShelf(): void {
    const wrap = el('saved-gallery-wrap');
    const strip = el('saved-gallery-strip');
    if (savedBooklets.length === 0) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    strip.innerHTML = savedBooklets
      .slice(0, 8)
      .map(
        (rec, idx) => `
      <button type="button" class="gallery-chip" data-idx="${idx}">
        <span class="gallery-dots">${rec.colors.slice(0, 3).map((c) => `<i style="background:${c}"></i>`).join('')}</span>
        <strong></strong>
        <small>NO.${String(rec.no).padStart(3, '0')}</small>
      </button>`,
      )
      .join('');
    strip.querySelectorAll<HTMLButtonElement>('.gallery-chip').forEach((btn) => {
      btn.querySelector('strong')!.textContent=savedBooklets[Number(btn.dataset.idx)].title;
      btn.addEventListener('click', () => {
        const rec = savedBooklets[Number(btn.dataset.idx)];
        if (!rec) return;
        void showSavedBook(rec);
      });
    });
  }

  function currentBookletOptions() {
    if (!activeBooklet) return null;
    return {
      atlas,
      config: activeBooklet.config,
      sim: activeBooklet.sim,
      locale,
      heroSnapshot: activeBooklet.heroSnapshot,
      steps: activeBooklet.steps,
      customTitle: el<HTMLInputElement>('card-title-input').value,
      author: el<HTMLInputElement>('card-author-input').value,
      note: el<HTMLInputElement>('card-note-input').value,
      issueNo: issueCount,
      createdAt: activeBooklet.createdAt,
      theme: bookletTheme,
    };
  }

  function openBookletStudio(
    explicitConfig?: MixConfig,
    explicitSim?: SimulationResult,
    initialPage: 0 | 1 | 2 | 3 = 0,
  ): void {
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
    galleryRequest++;
    const heroSnapshot = scene.captureSnapshot();
    activeBooklet = { config, sim, heroSnapshot, steps: [...craftSteps] };
    el('card-reshoot-btn').hidden=false;
    setPaper(bookletTheme);
    el<HTMLInputElement>('card-title-input').value = zh() ? sim.titleZh : sim.titleEn;
    el('creation-modal').hidden = false;
    renderSavedBookletShelf();
    reader.refresh(initialPage);
  }

  el('card-theme-bar').querySelectorAll<HTMLButtonElement>('.theme-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      setPaper(btn.dataset.theme as BookletTheme);
      if(activeBooklet?.record) {
        activeBooklet.record.theme=bookletTheme;
        saveCurrentBook();
      }
      synth.playUiTick();
      reader.refresh();
    });
  });
  el('page-prev').addEventListener('click',()=>reader.step(-1));
  el('page-next').addEventListener('click',()=>reader.step(1));

  el('card-btn').addEventListener('click', () => {
    unlockAudio();
    synth.playUiTick();
    if(!craftSteps.length && savedBooklets.length && game.chef.holding?.kind!=='cup_filled')
      void showSavedBook(savedBooklets[0]);
    else void openBookletStudio();
  });

  el('hud-settings-btn').addEventListener('click', () => {
    unlockAudio();
    synth.playUiTick();
    el('settings-modal').hidden = false;
  });

  el('action-hint').addEventListener('click', () => {
    if (knife.active()) return;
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
    synth.playUiTick();
    closeBook();
  });
  el('card-reshoot-btn').addEventListener('click', () => {
    closeBook();
    if(craft.stage()!=='finish') showToast(zh() ? '调好镜头后点击「小册子」即可重拍封面' : 'Frame your shot and click Zine to reshoot cover');
  });
  function saveCurrentBook() {
    const rec=activeBooklet?.record;
    if(!rec) return;
    if(latestBook?.record.id===rec.id) latestBook.record=rec;
    savedBooklets=saveBookletRecord(rec);
    renderSavedBookletShelf();
  }

  for(const field of ['title','author','note'] as const) {
    const input=el<HTMLInputElement>('card-'+field+'-input');
    input.addEventListener('input',()=>reader.refresh());
    input.addEventListener('change',()=>{
      const rec=activeBooklet?.record;
      if(!rec) return;
      rec[field]=input.value.trim();
      saveCurrentBook();
    });
  }
  el('pair-from-booklet').addEventListener('click', () => {
    const opts = currentBookletOptions();
    if (!opts) return;
    const card = new URL('./drink-card.html', location.href);
    card.searchParams.set('lang', locale);
    // Keep the kitchen and its unfinished booklet available in the original tab.
    card.hash = new URLSearchParams({
      color: opts.sim.colors[1], title: opts.customTitle, author: opts.author, note: opts.note,
      ...(activeBooklet?.record ? {book:activeBooklet.record.id} : {}),
    }).toString();
    window.open(card.href, '_blank', 'noopener');
  });
  // Capture the selected page and its metadata at click time. The live
  // canvas may still be showing the previous sheet or a partial turn.
  async function downloadBook(full:boolean) {
    const opts=currentBookletOptions();
    if(!opts) return;
    const page=reader.page;
    const button=el<HTMLButtonElement>(full?'card-download-full-btn':'card-download-btn');
    if(button.disabled) return;
    button.disabled=true;
    try {
      const output=full ? await renderFullBookletScroll(opts) : document.createElement('canvas');
      if(!full) await renderBookletPage(output,opts,page);
      const file=await new Promise<Blob|null>(resolve=>output.toBlob(resolve,'image/png'));
      if(!file) throw Error('PNG encoding failed');
      const link=document.createElement('a');
      link.href=URL.createObjectURL(file);
      link.download='cool-corner-zine-'+String(opts.issueNo).padStart(3,'0')+(full?'':'-p'+(page+1))+'.png';
      link.click();
      window.setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      if(full) synth.playServeChime();
      showToast(full ? (zh()?'已导出四页手作小册子':'Four-page zine exported') :
        (zh()?'已导出第 '+(page+1)+' 页':'Page '+(page+1)+' exported'));
    } catch {
      showToast(zh()?'导出失败，请再试一次':'Export failed. Please try again.');
    } finally {button.disabled=false;}
  }
  el('card-download-full-btn').addEventListener('click',()=>void downloadBook(true));
  el('card-download-btn').addEventListener('click',()=>void downloadBook(false));
  el('card-copy-btn').addEventListener('click', async () => {
    if (!activeBooklet) return;
    const url = buildShareableRecipeUrl(activeBooklet.config, atlas, locale);
    try {
      await navigator.clipboard.writeText(url);
      showToast(zh() ? '复刻链接已复制，发给朋友即可打开 3D 同款！' : 'Shareable 3D recipe link copied!');
    } catch {
      showToast(url);
    }
  });

  function beginDrink():void {
    enterGameFromTitle();
    craft.start(game);
  }
  el('start-make').onclick=beginDrink;
  el('make-btn').onclick=()=>{
    unlockAudio();
    resetControls();
    craft.start(game,craftSteps);
  };
  function startAtBoard():void {
    enterGameFromTitle();
    const board=game.tiles.find(t=>t.kind==='chop')!;
    game.chef.x=board.x+.5;game.chef.z=board.z+1.5;game.chef.facing=Math.PI;
    board.item={kind:'whole_fruit',fruitId:game.crateFruits[0],rinsed:false};
    craft.start(game);
  }
  el('start-board').addEventListener('click',startAtBoard);
  let shownWalkHint = false;
  function hintWalk(): void {
    if (shownWalkHint) return;
    shownWalkHint = true;
    const touch = matchMedia('(any-pointer: coarse)').matches;
    showToast(touch
      ? (zh() ? '左下摇杆走动，拖动画面转视角' : 'Move with the stick. Drag the scene to look around.')
      : (zh() ? 'WASD 走动，拖动转视角，V 切换视角' : 'WASD to walk · Drag to look · V to change view'));
  }
  el('craft-roam').addEventListener('click', hintWalk);
  el('start-enter').addEventListener('click', () => {
    enterGameFromTitle();
    hintWalk();
  });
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
    restartGame();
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

  let bookBackdropReady=false;
  window.addEventListener('resize', () => {
    scene.resize();
    bookBackdropReady=false;
  });

  applyLocale();

  // If opened from a friend's shared zine link, unfold their booklet right away!
  if (sharedMix) {
    const sharedSim = simulateMix(atlas, sharedMix);
    window.setTimeout(() => {
      void openBookletStudio(sharedMix, sharedSim, 0);
    }, 450);
  }

  // ==================== MAIN LOOP ====================
  let lastNow = performance.now();
  document.addEventListener('visibilitychange', () => { lastNow = performance.now(); });
  let lastHudSync = 0;
  let wasOutsideShop = false;
  let lastDoorChimeAt = 0;

  function tick(now: number): void {
    const dt = Math.min(MAX_FRAME_TIME, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;

    // Preserve the last WebGL frame beneath the reader. Page gestures and
    // PNG export need the paper canvas only, not the whole kitchen at 60 Hz.
    const reading=!el('creation-modal').hidden;
    if(reading && bookBackdropReady) {
      requestAnimationFrame(tick);
      return;
    }
    bookBackdropReady=reading;
    const modalOpen =
      onTitleScreen ||
      !el('settings-modal').hidden ||
      !el('crates-modal').hidden ||
      reading;
    if (modalOpen && (drag || stickPointer !== null || keys.size)) resetControls();
    if (!modalOpen) {
      let forwardInput = -stickY;
      let rightInput = stickX;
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

      const handInput=craft.before(dt);
      stepKitchen(game, atlas, dt, {
        ...handInput,
        moveX,
        moveZ,
        lockFacing: scene.getCameraMode() === 'first' ? yaw : undefined,
      });
    }

    if (game.events.length > 0) {
      const evs = game.events.splice(0, game.events.length);
      scene.consumeEvents(evs);
      for (const ev of evs) {
        if (ev.type === 'pickup' || ev.type === 'throw') {
          synth.playPickup();
          if (!craft.active() && ev.type === 'pickup' && game.chef.holding?.kind === 'whole_fruit' && !game.chef.holding.rinsed) {
            const fid = game.chef.holding.fruitId;
            const fn = fruitShortName(fid);
            recordCraftStep('harvest', '选果', 'Harvest', `从木箱挑出新鲜的「${fn}」`, `Hand-picked fresh ${fn} from the crate`, fid);
          }
        } else if (ev.type === 'place' || ev.type === 'land') synth.playPlace();
        else if (ev.type === 'dash') synth.playDash();
        else if (ev.type === 'jump') synth.playJump();
        else if (ev.type === 'chef_land') synth.playLand(!!ev.shake);
        else if (ev.type === 'footstep') {
          const gy = getGroundHeight(ev.x - game.width / 2, ev.z - game.height / 2);
          synth.playFootstep(gy < -0.05);
        } else if (ev.type === 'chop') synth.playSlice(Math.floor(Math.random() * 3));
        else if (ev.type === 'open_board') {
          const board=game.tiles[Math.floor(ev.z)*game.width+Math.floor(ev.x)];
          resetControls();
          knife.open(game, board);
        } else if (ev.type === 'rinse_done') {
          synth.playIceClink();
          if(craft.active()) continue;
          spawnWorldPop(ev.x, ev.z, zh() ? '洗净' : 'RINSED');
          recordCraftStep('rinse', '净洗', 'Rinse', '山泉微凉，轻洗果皮余香', 'Rinsed crisp under sparkling water');
        } else if (ev.type === 'blend_stop') {
          if(craft.active()) continue;
          recordCraftStep('blend', '调和', 'Blend', '细密搅打，色泽与果香交融', 'Blended into a pastel velvety swirl');
        } else if (ev.type === 'blend_warn') {
          synth.playPlace();
        } else if (ev.type === 'pour_cup') {
          synth.playIceClink();
          if(craft.active()) continue;
          if (!craftSteps.some((s) => s.step === 'blend')) {
            recordCraftStep('blend', '调和', 'Blend', '慢速搅打出丝滑果香质感', 'Blended gently to a silky finish');
          }
          recordCraftStep('pour', '装杯', 'Pour', '将冰凉奶昔倒入冷饮杯中', 'Poured chilled milkshake into the glass');
        } else if (ev.type === 'trash') {
          synth.playTrash();
          if (ev.label === 'CLEARED') {
            spawnWorldPop(ev.x, ev.z, zh() ? '已清空' : 'CLEARED');
          }
        } else if (ev.type === 'hint') {
          synth.playPlace();
          const msgMap: Record<string, [string, string]> = {
            CHOP_FIRST: ['Chop fruit first!', '先去案板切块'],
            ADD_FRUIT_FIRST: ['Add chopped fruit!', '先放入切好的果块'],
            BLEND_FIRST: ['Blend first (E)!', '先按 E 搅打'],
            BLENDER_FULL: ['Blender full (max 3)!', '最多混搭 3 种水果'],
            CLEAR_BLENDER: ['Empty jar first!', '先清空搅拌杯'],
          };
          const pair = msgMap[ev.label ?? ''];
          if (pair) spawnWorldPop(ev.x, ev.z, zh() ? pair[1] : pair[0], true);
        } else if (ev.type === 'serve_ok') {
          synth.playComboServe(2);
          spawnWorldPop(ev.x, ev.z, zh() ? '特调完成' : 'CRAFTED');
          const p = loadProgress();
          p.served += 1;
          issueCount = p.served;
          p.unlockedFamilies = [...game.unlockedFamilies];
          saveProgress(p);
          if (!craftSteps.some((s) => s.step === 'pour')) {
            recordCraftStep('pour', '成品', 'Served', '落日余晖下的街角出品时刻', 'Finished at the golden-hour pass');
          }
          // Archive this bound booklet & place a live 3D voxel trophy cup on the West window bar!
          if (game.lastServed) {
            const served = game.lastServed;
            const record:SavedBookletRecord={
              id: `z-${Date.now()}`,
              no: issueCount,
              title: zh() ? served.sim.titleZh : served.sim.titleEn,
              author: el<HTMLInputElement>('card-author-input').value.trim(),
              note: el<HTMLInputElement>('card-note-input').value.trim(),
              config: served.config,
              colors: served.sim.colors,
              garnishColor: served.sim.garnishColor,
              theme: bookletTheme,
              stepCount: craftSteps.length,
              createdAt: Date.now(),
            };
            savedBooklets=saveBookletRecord(record);
            const heroSnapshot=scene.captureCraftFrame(1152,1.225);
            latestBook={record,heroSnapshot,steps:[...craftSteps]};
            void saveBookletPhotos(record.id,heroSnapshot,latestBook.steps);
            scene.syncGalleryCups(savedBooklets);
            craftSteps=[];
            updateZineButtonLabel();
            void showSavedBook(record);
          }
        }
      }
    }

    const motor=game.tiles.find(t=>t.blender?.running)?.blender;
    const audible=!modalOpen&&!document.hidden;
    synth.update(motor && audible ? .75 : 0,motor?.blendProgress??0,audible?craft.water():null,craft.flowStrength());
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

    knife.tick(dt);
    const liveRes = scene.render(game, dt, now * 0.001);
    knife.afterRender();
    if(!modalOpen) craft.after();
    if (liveRes.birdStartled && !onTitleScreen) {
      synth.playBirdChirp();
    }
    if (!knife.active()&&!craft.active()) renderWorldOverlays();

    if (now - lastHudSync > 120) {
      lastHudSync = now;
      renderHudNumbers();
    }

    requestAnimationFrame(tick);
  }

  if (new URLSearchParams(location.search).get('station')==='cut' && onTitleScreen) startAtBoard();
  if (new URLSearchParams(location.search).get('make')==='1' && onTitleScreen) beginDrink();
  requestAnimationFrame(tick);
}

boot().catch((err) => {
  console.error(err);
});
