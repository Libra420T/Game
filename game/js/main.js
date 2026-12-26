import {
  GAME_DAY_SECONDS,
  GRID_TILE,
  PROPERTIES,
  RADIO_STATIONS,
  WEAPONS,
} from './sim/constants.js';
import { buildWorld, getDistrictAt, getPropertyBuilding } from './sim/worldGen.js';
import { createInitialState, deserializeSave, getFurnitureDef, serializeSave } from './sim/state.js';
import {
  applyFurnitureRewards,
  buyAndPlaceFurniture,
  canPlaceFurniture,
  clampNeed,
  getFurnitureFootprint,
  moveFurnitureItem,
  rotateFurnitureItem,
  sellFurnitureItem,
  tickNeeds,
} from './sim/needsAndLife.js';
import {
  addHeat,
  clearHeat,
  createRuntimeEntities,
  getPlayerVehicle,
  performPlayerAttack,
  resprayAtAutoShop,
  tryEnterOrExitVehicle,
  updateWorldSimulation,
} from './sim/crimeAndTraffic.js';
import { checkStoryProgression, completeActiveMission } from './sim/missions.js';
import { SoundEngine } from './audio/synth.js';
import { WorldRenderer } from './render/renderer.js';
import { AppBridge } from './ui/bridge.js';
import { InputController } from './ui/controls.js';
import { ModalManager } from './ui/phoneAndModals.js';
import {
  AdaptivePerformanceMonitor,
  detectHardwareProfile,
  resolveEffectiveGraphics,
} from './sim/graphicsProfile.js';

const world = buildWorld();
let state = null;
let runtime = null;

const hwProfile = detectHardwareProfile(AppBridge.getDeviceHardwareInfo());
const perfMonitor = new AdaptivePerformanceMonitor();
let effectiveGfx = resolveEffectiveGraphics(null, hwProfile, 0);

const audio = new SoundEngine();
const renderer = new WorldRenderer(
  document.getElementById('world-canvas'),
  document.getElementById('minimap-canvas')
);

const uiState = {
  buildMode: false,
  placingDefId: null,
  placingRot: 0,
  selectedFurnitureUid: null,
  movingSelected: false,
  ghostTile: null,
  ghostValid: false,
  needsExpanded: false,
};

window.__onStartupOtaAvailable = (manifest) => {
  if (manifest?.versionName) {
    showToast(`Update v${manifest.versionName} ready! Open Phone → Display & OTA.`);
  }
};

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast-banner');
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 3200);
}

function saveNow() {
  if (!state) return;
  AppBridge.saveGame(serializeSave(state));
}

function refreshEffectiveGraphics() {
  if (!state) return;
  effectiveGfx = resolveEffectiveGraphics(
    state.settings.performance,
    hwProfile,
    perfMonitor.adaptiveLevel
  );
}

function spawnGarageCar(typeId) {
  const existingOwned = runtime.vehicles.find((v) => v.isPlayerOwned);
  if (existingOwned) {
    existingOwned.typeId = typeId;
    existingOwned.x = world.garagePad.spawnX;
    existingOwned.y = world.garagePad.spawnY;
    existingOwned.angle = 0;
    existingOwned.vx = 0;
    existingOwned.vy = 0;
    existingOwned.hp = existingOwned.maxHp;
  }
}

const modals = new ModalManager({
  getState: () => state,
  setState: (s) => {
    state = s;
  },
  replaceState: (newState) => {
    state = newState;
    runtime = createRuntimeEntities(world, state);
    audio.setStation(state.radioStation);
    audio.setVolumes(state.settings.musicVolume, state.settings.sfxVolume);
    refreshEffectiveGraphics();
  },
  startNewGame: (profile) => {
    state = createInitialState(profile);
    runtime = createRuntimeEntities(world, state);
    audio.setStation(state.radioStation);
    audio.setVolumes(state.settings.musicVolume, state.settings.sfxVolume);
    refreshEffectiveGraphics();
    saveNow();
    showToast(`Welcome to Solaria Bay, ${state.player.name}!`);
  },
  onGraphicsChanged: () => {
    perfMonitor.adaptiveLevel = 0;
    refreshEffectiveGraphics();
    saveNow();
  },
  getPerformanceSnapshot: () => ({
    hw: hwProfile,
    effective: effectiveGfx,
    currentFps: perfMonitor.currentFps,
  }),
  world,
  get runtime() {
    return runtime;
  },
  audio,
  uiState,
  toast: showToast,
  saveNow,
  spawnGarageCar,
});

// Initialize saved game or prompt Character Creator
const savedRaw = AppBridge.loadGame();
const loadedState = deserializeSave(savedRaw);
if (loadedState) {
  state = loadedState;
  runtime = createRuntimeEntities(world, state);
  audio.setStation(state.radioStation);
  audio.setVolumes(state.settings.musicVolume, state.settings.sfxVolume);
} else {
  state = createInitialState();
  runtime = createRuntimeEntities(world, state);
  modals.openCreator();
}

// Compute nearest context action for player (Furniture, NPC, Door/Shop, Vehicle)
function findNearestContext() {
  if (!state || !runtime) return null;
  const p = state.player;

  if (p.vehicleId) {
    return { kind: 'exit_car', label: 'Exit Ride' };
  }

  // 1. Inside owned property: check nearby furniture
  if (p.insidePropertyId) {
    const b = getPropertyBuilding(world, p.insidePropertyId);
    const propState = state.home.properties[p.insidePropertyId];
    if (b && propState) {
      let bestItem = null;
      let bestDist = 66;
      for (const item of propState.furniture) {
        const def = getFurnitureDef(item.defId);
        if (!def) continue;
        const fp = getFurnitureFootprint(def, item.rot);
        const cx = b.interior.originX + (item.gx + fp.w / 2) * GRID_TILE;
        const cy = b.interior.originY + (item.gy + fp.h / 2) * GRID_TILE;
        const d = Math.hypot(cx - p.x, cy - p.y);
        if (d < bestDist) {
          bestDist = d;
          bestItem = { item, def };
        }
      }
      if (bestItem) {
        return {
          kind: 'furniture',
          label: bestItem.def.actionLabel,
          data: bestItem,
        };
      }
    }
    return null;
  }

  // 2. Named NPC nearby
  for (const ped of runtime.peds) {
    if (!ped.namedId) continue;
    if (Math.hypot(ped.x - p.x, ped.y - p.y) < 62) {
      return { kind: 'npc', label: `Talk: ${ped.name.split(' ')[0]}`, data: ped };
    }
  }

  // 3. Interactive City Landmarks (Diner, Bodega, Club, BayMotors, Arcade Vault, Hospital)
  for (const b of world.buildings) {
    if (!b.door || b.kind === 'decor' || b.kind === 'property') continue;
    if (Math.hypot(b.door.x - p.x, b.door.y - p.y) < 68) {
      return { kind: 'landmark', label: b.door.label, data: b };
    }
  }

  // 4. Nearby Vehicle
  for (const v of runtime.vehicles) {
    if (Math.hypot(v.x - p.x, v.y - p.y) < 66) {
      return { kind: 'enter_car', label: `Drive ${v.name.split(' ')[0]}`, data: v };
    }
  }

  return null;
}

function handleInteract() {
  const p = state.player;
  if (p.actionState) return;
  const ctx = findNearestContext();
  if (!ctx) {
    showToast('Walk near a car, NPC, shop door, or furniture!');
    return;
  }

  if (ctx.kind === 'exit_car' || ctx.kind === 'enter_car') {
    const res = tryEnterOrExitVehicle(state, world, runtime, {
      onToast: showToast,
    });
    if (res.ok) {
      audio.playSfx('tap');
      AppBridge.haptic('light', state.settings.haptics);
    }
    return;
  }

  if (ctx.kind === 'npc') {
    modals.openNpcDialog(ctx.data);
    return;
  }

  if (ctx.kind === 'furniture') {
    const { item, def } = ctx.data;
    const runReward = () => {
      const iconMap = { sleep: '💤', kitchen: '☕', bath: '🚿', fun: '🎮', hustle: '⚡', decor: '✨' };
      p.actionState = {
        label: def.actionLabel,
        icon: iconMap[def.category] || '★',
        timer: def.duration || 1.6,
        total: def.duration || 1.6,
        def,
        itemUid: item.uid,
      };
      audio.playSfx('tap');
    };

    if (def.minigame === 'cook') {
      modals.openMiniGame('cook', 'Solaria Chef Range', (won) => {
        if (won) runReward();
      });
    } else {
      runReward();
    }
    return;
  }

  if (ctx.kind === 'landmark') {
    const b = ctx.data;
    if (b.kind === 'respray') {
      const res = resprayAtAutoShop(state, runtime);
      showToast(res.ok ? 'BayMotors Respray cleared Heat!' : res.reason);
      if (res.ok) audio.playSfx('cash');
    } else if (b.kind === 'diner') {
      if (p.cash < 28) return showToast('Need $28 for Sunset Tacos!');
      p.cash -= 28;
      p.needs.hunger = clampNeed(p.needs.hunger + 65);
      p.needs.fun = clampNeed(p.needs.fun + 12);
      audio.playSfx('cash');
      showToast('Enjoyed hot Sunset Tacos (+65 Hunger)!');
    } else if (b.kind === 'bodega') {
      if (p.cash < 22) return showToast('Need $22 for TurboBean Espresso!');
      p.cash -= 22;
      p.needs.energy = clampNeed(p.needs.energy + 45);
      p.needs.hunger = clampNeed(p.needs.hunger + 22);
      audio.playSfx('cash');
      showToast('TurboBean Espresso boost (+45 Energy)!');
    } else if (b.kind === 'club') {
      p.needs.fun = clampNeed(p.needs.fun + 45);
      p.needs.social = clampNeed(p.needs.social + 32);
      audio.playSfx('success');
      showToast('Danced at Club Helios (+Fun & Social)!');
    } else if (b.kind === 'hospital') {
      if (p.cash < 45) return showToast('Need $45 for Medkit!');
      p.cash -= 45;
      p.hp = p.maxHp;
      audio.playSfx('success');
      showToast('Coast Med patch-up: HP restored to 100!');
    } else if (b.kind === 'heist') {
      if (state.activeMission?.kind === 'heist' && state.activeMission.phase === 'infiltrate') {
        modals.openMiniGame('heist', 'Arcade Vault Cipher', (won) => {
          if (won) {
            state.activeMission.phase = 'escape';
            addHeat(state, state.activeMission.heatAdded || 210);
            audio.playSfx('cash');
            AppBridge.haptic('heavy', state.settings.haptics);
            showToast('Vault cracked! Get back to Palms Studio and shake the Heat!');
          }
        });
      } else {
        showToast('Accept the Arcade Vault Job on your Phone to trigger this heist!');
      }
    }
  }
}

function handleBuildTap(clientX, clientY) {
  if (!uiState.buildMode || !state.player.insidePropertyId) return;
  const b = getPropertyBuilding(world, state.player.insidePropertyId);
  if (!b) return;

  const rect = renderer.canvas.getBoundingClientRect();
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  const wx = (sx - rect.width / 2) / renderer.zoom + renderer.camX;
  const wy = (sy - rect.height / 2) / renderer.zoom + renderer.camY;

  const gx = Math.floor((wx - b.interior.originX) / GRID_TILE);
  const gy = Math.floor((wy - b.interior.originY) / GRID_TILE);
  if (gx < 0 || gy < 0 || gx >= b.interior.cols || gy >= b.interior.rows) return;

  if (uiState.placingDefId) {
    const res = buyAndPlaceFurniture(
      state,
      state.player.insidePropertyId,
      uiState.placingDefId,
      gx,
      gy,
      uiState.placingRot
    );
    if (res.ok) {
      audio.playSfx('cash');
      AppBridge.haptic('medium', state.settings.haptics);
      showToast(`Placed ${res.itemName}!`);
      uiState.placingDefId = null;
      uiState.ghostTile = null;
    } else {
      showToast(res.reason);
    }
    return;
  }

  if (uiState.movingSelected && uiState.selectedFurnitureUid) {
    const res = moveFurnitureItem(
      state,
      state.player.insidePropertyId,
      uiState.selectedFurnitureUid,
      gx,
      gy
    );
    if (res.ok) {
      audio.playSfx('tap');
      AppBridge.haptic('light', state.settings.haptics);
      uiState.movingSelected = false;
      document.getElementById('btn-build-move')?.classList.remove('btn-primary');
      showToast('Moved furniture!');
    } else {
      showToast(res.reason);
    }
    return;
  }

  // Select existing furniture under tapped tile
  const propState = state.home.properties[state.player.insidePropertyId];
  const hit = propState.furniture.find((item) => {
    const def = getFurnitureDef(item.defId);
    if (!def) return false;
    const fp = getFurnitureFootprint(def, item.rot);
    return gx >= item.gx && gx < item.gx + fp.w && gy >= item.gy && gy < item.gy + fp.h;
  });
  uiState.selectedFurnitureUid = hit ? hit.uid : null;
  if (hit) audio.playSfx('tap');
}

const input = new InputController({
  stickZone: document.getElementById('stick-zone'),
  stickBase: document.getElementById('stick-base'),
  stickKnob: document.getElementById('stick-knob'),
  canvas: document.getElementById('world-canvas'),
  onAction: (action, payload) => {
    if (action === 'unlockAudio') {
      audio.unlock();
      return;
    }
    if (action === 'interact') handleInteract();
    if (action === 'vehicleToggle') {
      const res = tryEnterOrExitVehicle(state, world, runtime, { onToast: showToast });
      if (!res.ok) showToast(res.reason);
      else audio.playSfx('tap');
    }
    if (action === 'attack') {
      const res = performPlayerAttack(state, runtime, {
        onToast: showToast,
        onSfx: (s) => audio.playSfx(s),
      });
      if (res?.hitCount > 0) AppBridge.haptic('medium', state.settings.haptics);
    }
    if (action === 'cycleWeapon') {
      const idx = WEAPONS.findIndex((w) => w.id === state.player.weaponId);
      state.player.weaponId = WEAPONS[(idx + 1) % WEAPONS.length].id;
      audio.playSfx('tap');
      showToast(`Equipped: ${WEAPONS.find((w) => w.id === state.player.weaponId).name}`);
    }
    if (action === 'cycleRadio') {
      const idx = RADIO_STATIONS.findIndex((r) => r.id === state.radioStation);
      const next = RADIO_STATIONS[(idx + 1) % RADIO_STATIONS.length];
      state.radioStation = next.id;
      audio.setStation(next.id);
      audio.playSfx('tap');
      showToast(`Radio: ${next.name}`);
    }
    if (action === 'horn') {
      audio.playSfx('horn');
    }
    if (action === 'openPhone') {
      modals.openPhone();
    }
    if (action === 'toggleNeeds') {
      uiState.needsExpanded = !uiState.needsExpanded;
      document.getElementById('needs-drawer').classList.toggle('open', uiState.needsExpanded);
    }
    if (action === 'toggleBuild') {
      if (!state.player.insidePropertyId) {
        showToast('Enter your apartment first to toggle Build Mode!');
        return;
      }
      uiState.buildMode = !uiState.buildMode;
      uiState.placingDefId = null;
      uiState.selectedFurnitureUid = null;
      uiState.movingSelected = false;
      document.getElementById('build-toolbar').classList.toggle('hidden', !uiState.buildMode);
      audio.playSfx('tap');
    }
    if (action === 'buildCatalog') {
      uiState.movingSelected = false;
      modals.openBuildCatalog();
    }
    if (action === 'buildMove') {
      if (!uiState.selectedFurnitureUid) {
        showToast('Tap any piece of furniture in your room first!');
        return;
      }
      uiState.movingSelected = !uiState.movingSelected;
      document.getElementById('btn-build-move')?.classList.toggle('btn-primary', uiState.movingSelected);
      if (uiState.movingSelected) showToast('Tap destination tile to move item!');
    }
    if (action === 'buildRotate') {
      if (uiState.placingDefId) {
        uiState.placingRot = (uiState.placingRot + 1) % 4;
      } else if (uiState.selectedFurnitureUid && state.player.insidePropertyId) {
        const res = rotateFurnitureItem(state, state.player.insidePropertyId, uiState.selectedFurnitureUid);
        if (!res.ok) showToast(res.reason);
      }
    }
    if (action === 'buildSell') {
      if (uiState.selectedFurnitureUid && state.player.insidePropertyId) {
        const res = sellFurnitureItem(state, state.player.insidePropertyId, uiState.selectedFurnitureUid);
        if (res.ok) {
          audio.playSfx('cash');
          showToast(`Sold ${res.itemName} (+$${res.refund})`);
          uiState.selectedFurnitureUid = null;
        }
      }
    }
    if (action === 'canvasTap' && payload) {
      handleBuildTap(payload.clientX, payload.clientY);
    }
  },
});

// HUD Dom References
const hudCash = document.getElementById('hud-cash');
const hudTime = document.getElementById('hud-time');
const hudDistrict = document.getElementById('hud-district');
const hudStars = document.getElementById('hud-stars');
const hudHpFill = document.getElementById('hud-hp-fill');
const hudMission = document.getElementById('hud-mission');
const hudRadio = document.getElementById('hud-radio');
const hudFps = document.getElementById('hud-fps');
const btnInteract = document.getElementById('btn-interact');
const btnWeapon = document.getElementById('btn-weapon');
const footControls = document.getElementById('foot-controls');
const carControls = document.getElementById('car-controls');
const btnBuildToggle = document.getElementById('btn-build-toggle');

refreshEffectiveGraphics();

function updateHud(nearestCtx) {
  const p = state.player;
  hudCash.textContent = `$${p.cash.toLocaleString()}`;

  const hrs = Math.floor(state.timeOfDay) % 24;
  const mins = Math.floor((state.timeOfDay % 1) * 60);
  hudTime.textContent = `Day ${state.day} · ${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  hudDistrict.textContent = p.insidePropertyId
    ? PROPERTIES[p.insidePropertyId].name
    : getDistrictAt(p.x, p.y);

  hudStars.textContent = '★'.repeat(p.stars) + '☆'.repeat(Math.max(0, 5 - p.stars));
  hudStars.classList.toggle('wanted-active', p.stars > 0);
  hudHpFill.style.width = `${Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100))}%`;

  const stationObj = RADIO_STATIONS.find((r) => r.id === state.radioStation) || RADIO_STATIONS[0];
  hudRadio.textContent = `♪ ${stationObj.name}`;
  if (hudFps) {
    hudFps.classList.toggle('hidden', !effectiveGfx.showFpsHud);
    if (effectiveGfx.showFpsHud) {
      hudFps.textContent = `${perfMonitor.currentFps} FPS · ${effectiveGfx.name}`;
    }
  }

  if (state.activeMission) {
    const m = state.activeMission;
    const goalText =
      m.kind === 'heist' && m.phase === 'escape'
        ? 'Escape to Palms Studio & clear Heat!'
        : m.title;
    hudMission.textContent = `${goalText} (${Math.ceil(m.timeLeft)}s)`;
    hudMission.classList.remove('hidden');
  } else {
    hudMission.classList.add('hidden');
  }

  // Needs mini-bars inside drawer + pill summary
  const needKeys = ['energy', 'hunger', 'hygiene', 'fun', 'social', 'comfort'];
  let minNeed = 100;
  for (const key of needKeys) {
    const val = Math.round(p.needs[key]);
    if (val < minNeed) minNeed = val;
    const bar = document.getElementById(`need-fill-${key}`);
    if (bar) {
      bar.style.width = `${val}%`;
      bar.style.background = val < 25 ? '#fb7185' : val < 55 ? '#fbbf24' : '#34d399';
    }
  }
  const moodBadge = document.getElementById('hud-mood-badge');
  moodBadge.textContent = p.moodMultiplier >= 1.2 ? 'Thriving +25%' : minNeed < 25 ? 'Need Care!' : 'Mood OK';
  moodBadge.style.borderColor = minNeed < 25 ? '#fb7185' : p.moodMultiplier >= 1.2 ? '#34d399' : '#38bdf8';

  // Switch Foot vs Driving controls cleanly
  const inCar = Boolean(p.vehicleId);
  footControls.classList.toggle('hidden', inCar);
  carControls.classList.toggle('hidden', !inCar);
  btnBuildToggle.classList.toggle('hidden', !p.insidePropertyId);
  if (!p.insidePropertyId && uiState.buildMode) {
    uiState.buildMode = false;
    document.getElementById('build-toolbar').classList.add('hidden');
  }

  const wDef = WEAPONS.find((w) => w.id === p.weaponId) || WEAPONS[0];
  btnWeapon.textContent = wDef.name.split(' ')[0];

  if (nearestCtx) {
    btnInteract.textContent = nearestCtx.label;
    btnInteract.classList.add('highlighted');
  } else {
    btnInteract.textContent = 'Interact';
    btnInteract.classList.remove('highlighted');
  }
}

let lastFrame = performance.now();
let autosaveTimer = 0;

function gameLoop(now) {
  const rawDtMs = now - lastFrame;
  const targetFps = effectiveGfx?.targetFps || 60;
  if (targetFps < 100) {
    const minIntervalMs = 1000 / targetFps;
    if (rawDtMs < minIntervalMs - 1.5) {
      requestAnimationFrame(gameLoop);
      return;
    }
  }

  const dt = Math.min(0.05, rawDtMs / 1000);
  lastFrame = now;

  if (state && runtime) {
    const autoAdapting = state.settings?.performance?.preset === 'auto';
    if (perfMonitor.recordFrame(dt, targetFps, autoAdapting)) {
      refreshEffectiveGraphics();
    }

    // Advance Day/Night & Weather
    state.timeOfDay += (24 / GAME_DAY_SECONDS) * dt;
    if (state.timeOfDay >= 24) {
      state.timeOfDay -= 24;
      state.day += 1;
    }
    state.weatherTimer -= dt;
    if (state.weatherTimer <= 0) {
      state.weather = state.weather === 'clear' ? 'rain' : 'clear';
      state.weatherTimer = state.weather === 'rain' ? 40 : 120;
    }

    // Active Sims furniture action timer
    if (state.player.actionState) {
      state.player.actionState.timer -= dt;
      if (state.player.actionState.timer <= 0) {
        const finished = state.player.actionState;
        state.player.actionState = null;
        const reward = applyFurnitureRewards(state, finished.def);
        audio.playSfx(reward.cash > 0 ? 'cash' : 'success');
        AppBridge.haptic('success', state.settings.haptics);
        if (reward.skillResult?.leveledUp) {
          audio.playSfx('levelup');
          showToast(`${reward.skillResult.skillKey.toUpperCase()} reached Level ${reward.skillResult.newLevel}!`);
        } else if (reward.cash > 0) {
          showToast(`${finished.label}: +$${reward.cash}!`);
        } else {
          showToast(`Finished ${finished.label}!`);
        }
      }
    }

    const ctrl = input.getInput();
    const mag = Math.hypot(ctrl.moveX, ctrl.moveY);
    tickNeeds(state, dt, ctrl.sprint && mag > 0.1, Boolean(state.player.vehicleId));

    updateWorldSimulation(state, world, runtime, ctrl, dt, {
      onToast: showToast,
      onSfx: (s) => audio.playSfx(s),
      onHaptic: (h) => AppBridge.haptic(h, state.settings.haptics),
    });

    // Active Mission Progress & Timer
    if (state.activeMission) {
      const m = state.activeMission;
      m.timeLeft -= dt;
      if (m.timeLeft <= 0) {
        state.activeMission = null;
        showToast(`Time ran out on ${m.title}!`);
      } else {
        const tx = m.phase === 'escape' ? m.escapeX : m.targetX;
        const ty = m.phase === 'escape' ? m.escapeY : m.targetY;
        const d = Math.hypot(state.player.x - tx, state.player.y - ty);
        if (m.kind === 'goto' && d < 72) {
          if (m.heatAdded > 0) addHeat(state, m.heatAdded);
          const done = completeActiveMission(state);
          audio.playSfx('levelup');
          AppBridge.haptic('success', state.settings.haptics);
          showToast(`${done.title} Complete! +$${done.payout}`);
        } else if (m.kind === 'heist' && m.phase === 'escape' && d < 85 && state.player.stars === 0) {
          const done = completeActiveMission(state);
          audio.playSfx('levelup');
          AppBridge.haptic('success', state.settings.haptics);
          showToast(`HEIST COMPLETE! +$${done.payout} Loot Secured!`);
        } else if (m.kind === 'heist' && m.phase === 'escape' && d < 85 && state.player.stars > 0) {
          // Let player clear heat inside Palms Studio or BayMotors!
        }
      }
    }

    // Story chapter completion check
    const chRes = checkStoryProgression(state);
    if (chRes) {
      audio.playSfx('levelup');
      showToast(`Chapter Done: ${chRes.completedChapter.title} (+$${chRes.cashAwarded})!`);
    }

    // Audio Engine Continuous State
    const pVeh = getPlayerVehicle(state, runtime);
    const speed = pVeh ? Math.hypot(pVeh.vx, pVeh.vy) : 0;
    const copsNear =
      state.player.stars > 0 &&
      runtime.vehicles.some(
        (v) => v.isPolice && v.aiMode === 'police_chase' && Math.hypot(v.x - state.player.x, v.y - state.player.y) < 620
      );
    audio.updateContinuous(Boolean(pVeh), speed, copsNear, dt);

    // Update ghost tile preview if placing furniture
    if (uiState.buildMode && uiState.placingDefId && state.player.insidePropertyId) {
      const b = getPropertyBuilding(world, state.player.insidePropertyId);
      if (b) {
        const gx = Math.max(0, Math.min(b.interior.cols - 1, Math.floor((state.player.x - b.interior.originX) / GRID_TILE)));
        const gy = Math.max(0, Math.min(b.interior.rows - 1, Math.floor((state.player.y - b.interior.originY) / GRID_TILE)));
        uiState.ghostTile = { gx, gy };
        uiState.ghostValid = canPlaceFurniture(
          state,
          state.player.insidePropertyId,
          uiState.placingDefId,
          gx,
          gy,
          uiState.placingRot
        ).ok;
      }
    }

    const nearestCtx = findNearestContext();
    updateHud(nearestCtx);
    renderer.render(state, world, runtime, uiState, dt, effectiveGfx);

    autosaveTimer += dt;
    if (autosaveTimer >= 15) {
      autosaveTimer = 0;
      saveNow();
    }
  }

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
