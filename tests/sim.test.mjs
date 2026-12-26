import test from 'node:test';
import assert from 'node:assert/strict';

import { buildWorld, getDistrictAt, isPointInsideBuilding } from '../game/js/sim/worldGen.js';
import { createInitialState, serializeSave, deserializeSave, grantSkillXp } from '../game/js/sim/state.js';
import {
  buyAndPlaceFurniture,
  canPlaceFurniture,
  rotateFurnitureItem,
  sellFurnitureItem,
  buyProperty,
  tickNeeds,
  interactWithNpc,
  applyFurnitureRewards,
} from '../game/js/sim/needsAndLife.js';
import { NPC_ROSTER, PROPERTIES } from '../game/js/sim/constants.js';
import {
  createRuntimeEntities,
  addHeat,
  clearHeat,
  resprayAtAutoShop,
  tryEnterOrExitVehicle,
  updateWorldSimulation,
} from '../game/js/sim/crimeAndTraffic.js';
import { startGig, completeActiveMission, checkStoryProgression } from '../game/js/sim/missions.js';
import {
  AdaptivePerformanceMonitor,
  detectHardwareProfile,
  resolveEffectiveGraphics,
} from '../game/js/sim/graphicsProfile.js';

test('World generation places all properties and districts cleanly', () => {
  const world = buildWorld();
  assert.equal(world.size, 3200);
  assert.ok(world.landmarks.prop_studio);
  assert.ok(world.landmarks.prop_loft);
  assert.ok(world.landmarks.prop_penthouse);
  assert.ok(world.landmarks.baymotors);
  assert.ok(world.landmarks.arcade_vault);

  assert.equal(getDistrictAt(600, 600), 'Palms Heights');
  assert.equal(getDistrictAt(1500, 1500), 'Neon Downtown');
  assert.equal(getDistrictAt(2850, 1200), 'Solaria Beach');
  assert.equal(getDistrictAt(650, 2400), 'BayMotors');
});

test('Furniture build mode prevents overlapping, out-of-bounds, and doorway blocking', () => {
  const state = createInitialState({ name: 'Tester' });
  const studio = PROPERTIES.studio;

  // Doorway tile is at (floor(cols/2), rows - 1) = (4, 6)
  const doorCheck = canPlaceFurniture(state, 'studio', 'mini_fridge', 4, studio.rows - 1, 0);
  assert.equal(doorCheck.ok, false);

  // Out of bounds
  const oobCheck = canPlaceFurniture(state, 'studio', 'king_bed', studio.cols - 1, 2, 0);
  assert.equal(oobCheck.ok, false);

  // Valid empty spot at (1, 5)
  const buy = buyAndPlaceFurniture(state, 'studio', 'palm_plant', 1, 5, 0);
  assert.equal(buy.ok, true);
  assert.ok(state.player.cash < 850);

  // Cannot stack non-rug on occupied tile (1, 5)
  const overlap = canPlaceFurniture(state, 'studio', 'mini_fridge', 1, 5, 0);
  assert.equal(overlap.ok, false);

  // Selling refunds 80%
  const cashBeforeSell = state.player.cash;
  const sold = sellFurnitureItem(state, 'studio', buy.uid);
  assert.equal(sold.ok, true);
  assert.equal(state.player.cash, cashBeforeSell + 96);
});

test('Furniture rotation validates rotated dimensions against room bounds', () => {
  const state = createInitialState();
  state.player.cash = 2000;
  // Place 2x1 futon at x=0, y=3
  const res = buyAndPlaceFurniture(state, 'studio', 'futon', 0, 3, 0);
  assert.equal(res.ok, true);
  // Rotate 90deg -> becomes 1x2 at (0,3)-(0,4), which is empty!
  const rot = rotateFurnitureItem(state, 'studio', res.uid);
  assert.equal(rot.ok, true);
});

test('Needs decay, moodlet multiplier, and furniture rewards update properly', () => {
  const state = createInitialState();
  state.player.needs = { energy: 90, hunger: 90, hygiene: 90, fun: 90, social: 90, comfort: 90 };
  tickNeeds(state, 1, false, false);
  assert.equal(state.player.moodMultiplier, 1.25);
  assert.ok(state.player.moodlets.some((m) => m.id === 'inspired'));

  state.player.needs.energy = 10;
  tickNeeds(state, 1, false, false);
  assert.ok(state.player.moodlets.some((m) => m.id === 'exhausted'));

  const res = applyFurnitureRewards(state, {
    id: 'king_bed',
    restores: { energy: 85 },
    skill: 'hustle',
    skillXp: 40,
  });
  assert.ok(state.player.needs.energy > 90);
  assert.ok(res.skillResult.gained > 0);
});

test('NPC interactions update relationship scores and Charisma XP', () => {
  const state = createInitialState();
  const maya = NPC_ROSTER.find((n) => n.id === 'maya');
  const before = state.relationships.maya;
  const res = interactWithNpc(state, maya, 'joke');
  assert.equal(res.ok, true);
  assert.ok(state.relationships.maya > before);
  assert.ok(state.player.skills.charisma.xp > 0);
});

test('Vehicle enter/exit, driving movement, Heat escalation, and BayMotors respray work cleanly', () => {
  const world = buildWorld();
  const state = createInitialState();
  state.player.insidePropertyId = null;
  state.player.x = world.garagePad.spawnX + 10;
  state.player.y = world.garagePad.spawnY + 10;

  const runtime = createRuntimeEntities(world, state);
  const enter = tryEnterOrExitVehicle(state, world, runtime);
  assert.equal(enter.ok, true);
  assert.equal(enter.action, 'enter');

  const startX = state.player.x;
  for (let i = 0; i < 20; i++) {
    updateWorldSimulation(
      state,
      world,
      runtime,
      { moveX: 1, moveY: 0, gas: true, brake: false, drift: false, sprint: false },
      0.05
    );
  }
  assert.ok(state.player.x > startX + 10);

  addHeat(state, 200);
  assert.equal(state.player.stars, 2);

  const respray = resprayAtAutoShop(state, runtime);
  assert.equal(respray.ok, true);
  assert.equal(state.player.stars, 0);
  assert.equal(state.player.heat, 0);
});

test('Missions, story chapters, real estate, and save round-trip work end to end', () => {
  const world = buildWorld();
  const state = createInitialState({ name: 'Solaria Driver', aspiration: 'mogul' });
  state.storyProgress.usedHomeItem = true;
  state.storyProgress.openedPhone = true;
  const ch1 = checkStoryProgression(state);
  assert.ok(ch1);
  assert.equal(state.storyIndex, 1);

  const gig = startGig(state, world, 'gig_delivery');
  assert.equal(gig.ok, true);
  const done = completeActiveMission(state);
  assert.ok(done.payout > 260);

  state.player.cash = 3000;
  const boughtProp = buyProperty(state, 'loft');
  assert.equal(boughtProp.ok, true);
  assert.ok(state.home.ownedProperties.includes('loft'));

  const xpRes = grantSkillXp(state, 'driving', 150);
  assert.equal(xpRes.leveledUp, true);

  const json = serializeSave(state);
  const loaded = deserializeSave(json);
  assert.equal(loaded.player.name, 'Solaria Driver');
  assert.ok(loaded.home.ownedProperties.includes('loft'));
  assert.equal(loaded.storyIndex, 1);
  assert.equal(isPointInsideBuilding(world, 600, 600, 5, 'studio'), null);
});

test('Hardware tier detection, user custom graphics/FPS picks, and adaptive scaling work', () => {
  const lowHw = detectHardwareProfile({ cpuCores: 4, totalRamMb: 2048, isLowRamDevice: true });
  assert.equal(lowHw.tier, 'low');
  const autoLow = resolveEffectiveGraphics({ preset: 'auto', graphicsQuality: 'auto', targetFps: 'auto', resolutionScale: 'auto' }, lowHw, 0);
  assert.equal(autoLow.id, 'low');
  assert.equal(autoLow.targetFps, 30);

  const highHw = detectHardwareProfile({ cpuCores: 8, totalRamMb: 8192, isLowRamDevice: false });
  assert.equal(highHw.tier, 'high');
  const autoHigh = resolveEffectiveGraphics({ preset: 'auto', graphicsQuality: 'auto', targetFps: 'auto', resolutionScale: 'auto' }, highHw, 0);
  assert.equal(autoHigh.id, 'high');
  assert.equal(autoHigh.targetFps, 60);

  // User manual override takes precedence over hardware tier
  const custom = resolveEffectiveGraphics(
    { preset: 'custom', graphicsQuality: 'ultra', targetFps: '120', resolutionScale: '2', showFpsHud: true },
    lowHw,
    -2
  );
  assert.equal(custom.id, 'ultra');
  assert.equal(custom.targetFps, 120);
  assert.equal(custom.resolutionScale, 2);
  assert.equal(custom.showFpsHud, true);

  // Adaptive monitor steps down when sustained FPS < 78% of 60 FPS
  const mon = new AdaptivePerformanceMonitor();
  let stepped = false;
  for (let i = 0; i < 80; i++) {
    if (mon.recordFrame(0.045, 60, true)) stepped = true;
  }
  assert.equal(stepped, true);
  assert.equal(mon.adaptiveLevel, -1);
});
