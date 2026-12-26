import {
  BEACH_X,
  NPC_ROSTER,
  OCEAN_X,
  ROAD_X,
  ROAD_Y,
  VEHICLE_TYPES,
  WEAPONS,
  WORLD_SIZE,
} from './constants.js';
import { getPropertyBuilding, isPointInsideBuilding } from './worldGen.js';
import { grantSkillXp } from './state.js';

let entityCounter = 1;

export function createRuntimeEntities(world, state) {
  const vehicles = [];
  const peds = [];
  const pickups = [];
  const projectiles = [];
  const particles = [];
  const skidmarks = [];

  // Spawn player's garage car right outside Palms Studio
  const garageType = state.home.ownedGarageVehicleType || 'coupe';
  vehicles.push(
    makeVehicle(garageType, world.garagePad.spawnX, world.garagePad.spawnY, 0, {
      isPlayerOwned: true,
      color: '#fb7185',
    })
  );

  // Spawn parked coastal rides at hotspots
  const parkedSpots = [
    { type: 'supercar', x: 2495, y: 1525, angle: 0, color: '#f59e0b' },
    { type: 'pickup', x: 2450, y: 2180, angle: Math.PI / 2, color: '#059669' },
    { type: 'van', x: 1860, y: 1410, angle: 0, color: '#fde047' },
    { type: 'sedan', x: 1260, y: 1435, angle: Math.PI, color: '#38bdf8' },
    { type: 'coupe', x: 750, y: 2600, angle: 0, color: '#06b6d4' },
  ];
  for (const spot of parkedSpots) {
    vehicles.push(makeVehicle(spot.type, spot.x, spot.y, spot.angle, { color: spot.color }));
  }

  // Spawn cruising traffic cars along avenues & boulevards
  const trafficTypes = ['sedan', 'sedan', 'coupe', 'pickup', 'van', 'supercar'];
  for (let i = 0; i < 14; i++) {
    const horizontal = i % 2 === 0;
    const type = trafficTypes[i % trafficTypes.length];
    if (horizontal) {
      const ry = ROAD_Y[i % ROAD_Y.length];
      const dir = i % 4 === 0 ? 1 : -1;
      const laneOffset = dir > 0 ? 28 : -28;
      const rx = 250 + ((i * 397) % 2100);
      vehicles.push(
        makeVehicle(type, rx, ry + laneOffset, dir > 0 ? 0 : Math.PI, {
          aiMode: 'cruise',
          cruiseAxis: 'x',
          cruiseDir: dir,
          cruiseSpeed: 135 + (i % 4) * 20,
        })
      );
    } else {
      const rx = ROAD_X[i % ROAD_X.length];
      const dir = i % 3 === 0 ? 1 : -1;
      const laneOffset = dir > 0 ? -28 : 28;
      const ry = 250 + ((i * 443) % 2300);
      vehicles.push(
        makeVehicle(type, rx + laneOffset, ry, dir > 0 ? Math.PI / 2 : -Math.PI / 2, {
          aiMode: 'cruise',
          cruiseAxis: 'y',
          cruiseDir: dir,
          cruiseSpeed: 130 + (i % 3) * 22,
        })
      );
    }
  }

  // Named Sims-style NPCs at their districts
  for (const npc of NPC_ROSTER) {
    peds.push({
      id: `npc_${npc.id}`,
      namedId: npc.id,
      name: npc.name,
      role: npc.role,
      greeting: npc.greeting,
      x: npc.x,
      y: npc.y,
      homeX: npc.x,
      homeY: npc.y,
      angle: Math.PI / 2,
      skin: npc.skin,
      hair: npc.hair,
      top: npc.top,
      pants: npc.pants,
      hp: 120,
      maxHp: 120,
      hostile: false,
      isPolice: false,
      walkPhase: 0,
      wanderTimer: 1.5,
      vx: 0,
      vy: 0,
      knockTimer: 0,
    });
  }

  // Ambient pedestrians strolling sidewalks & beach
  const pedTops = ['#fb7185', '#38bdf8', '#fbbf24', '#34d399', '#e2e8f0', '#f97316'];
  const pedSkins = ['#f4cbb2', '#dfa57d', '#b8764c', '#76452c'];
  for (let i = 0; i < 16; i++) {
    const px = i < 4 ? 2700 + (i % 2) * 70 : ROAD_X[i % ROAD_X.length] + (i % 2 === 0 ? 84 : -84);
    const py = 320 + ((i * 211) % 2400);
    peds.push({
      id: `ped_${entityCounter++}`,
      namedId: null,
      name: 'Local Citizen',
      x: px,
      y: py,
      homeX: px,
      homeY: py,
      angle: (i % 4) * (Math.PI / 2),
      skin: pedSkins[i % pedSkins.length],
      hair: '#1f2430',
      top: pedTops[i % pedTops.length],
      pants: '#1e293b',
      hp: 65,
      maxHp: 65,
      hostile: false,
      isPolice: false,
      walkPhase: i * 0.7,
      wanderTimer: 0.5 + (i % 4),
      vx: 0,
      vy: 0,
      knockTimer: 0,
    });
  }

  return {
    vehicles,
    peds,
    pickups,
    projectiles,
    particles,
    skidmarks,
    policeSpawnTimer: 2,
    arrestProgress: 0,
    screenShake: 0,
  };
}

export function makeVehicle(typeId, x, y, angle, opts = {}) {
  const def = VEHICLE_TYPES[typeId] || VEHICLE_TYPES.sedan;
  const color = opts.color || def.colors[entityCounter % def.colors.length];
  return {
    id: `veh_${entityCounter++}`,
    typeId,
    name: def.name,
    x,
    y,
    vx: 0,
    vy: 0,
    angle,
    steerAngle: 0,
    hp: def.hp,
    maxHp: def.hp,
    color,
    isPolice: Boolean(def.isPolice),
    isPlayerOwned: Boolean(opts.isPlayerOwned),
    aiMode: opts.aiMode || 'parked', // 'parked' | 'cruise' | 'police_chase' | 'player'
    cruiseAxis: opts.cruiseAxis || 'x',
    cruiseDir: opts.cruiseDir || 1,
    cruiseSpeed: opts.cruiseSpeed || 140,
    sirenOn: Boolean(opts.sirenOn),
    driverOccupied: opts.aiMode === 'cruise' || opts.aiMode === 'police_chase',
    headlightsOn: false,
    drifting: false,
  };
}

export function addHeat(state, amount, reasonToast = null) {
  if (amount <= 0) return;
  const prevStars = state.player.stars;
  state.player.heat = Math.min(500, state.player.heat + amount);
  state.player.stars = Math.min(5, Math.floor(state.player.heat / 90));
  if (state.player.stars >= 1) {
    state.storyProgress.gainedHeat = true;
    state.player.heatCooldown = 14 + state.player.stars * 3;
    if (state.player.stars > (state.stats.topStarsSurvived || 0)) {
      state.stats.topStarsSurvived = state.player.stars;
    }
  }
  return { escalated: state.player.stars > prevStars, stars: state.player.stars, reasonToast };
}

export function clearHeat(state, runtime, wasRespray = false) {
  const hadHeat = state.player.stars > 0 || state.player.heat > 0;
  state.player.heat = 0;
  state.player.stars = 0;
  state.player.heatCooldown = 0;
  if (runtime) {
    runtime.arrestProgress = 0;
    for (const v of runtime.vehicles) {
      if (v.isPolice) {
        v.aiMode = 'cruise';
        v.sirenOn = false;
      }
    }
  }
  if (hadHeat) {
    state.storyProgress.clearedHeat = true;
  }
  return { cleared: hadHeat, wasRespray };
}

export function resprayAtAutoShop(state, runtime) {
  if (state.player.cash < 150) {
    return { ok: false, reason: 'Need $150 for BayMotors Respray & Repair.' };
  }
  state.player.cash -= 150;
  const veh = getPlayerVehicle(state, runtime);
  if (veh) {
    veh.hp = veh.maxHp;
    const def = VEHICLE_TYPES[veh.typeId];
    const colors = def?.colors || ['#38bdf8', '#fb7185', '#fbbf24'];
    const nextColor = colors[(colors.indexOf(veh.color) + 1) % colors.length];
    veh.color = nextColor;
  }
  clearHeat(state, runtime, true);
  return { ok: true, repaired: Boolean(veh) };
}

export function getPlayerVehicle(state, runtime) {
  if (!state.player.vehicleId || !runtime) return null;
  return runtime.vehicles.find((v) => v.id === state.player.vehicleId) || null;
}

export function spawnParticles(runtime, x, y, color, count = 8, speed = 90, life = 0.45, size = 4) {
  if (!runtime || runtime.particles.length > 260) return;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.35 + Math.random() * 0.85);
    runtime.particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      color,
      life,
      maxLife: life,
      size: size * (0.7 + Math.random() * 0.7),
    });
  }
}

export function tryEnterOrExitVehicle(state, world, runtime, callbacks = {}) {
  const player = state.player;
  if (player.insidePropertyId) return { ok: false, reason: 'Exit building first.' };

  if (player.vehicleId) {
    const veh = getPlayerVehicle(state, runtime);
    if (veh) {
      const sideX = veh.x + Math.cos(veh.angle - Math.PI / 2) * 32;
      const sideY = veh.y + Math.sin(veh.angle - Math.PI / 2) * 32;
      const blocked = isPointInsideBuilding(world, sideX, sideY, 12);
      player.x = blocked ? veh.x : Math.max(40, Math.min(OCEAN_X - 24, sideX));
      player.y = blocked ? veh.y : Math.max(40, Math.min(WORLD_SIZE - 40, sideY));
      veh.aiMode = 'parked';
      veh.sirenOn = false;
      veh.drifting = false;
    }
    player.vehicleId = null;
    return { ok: true, action: 'exit' };
  }

  let best = null;
  let bestDist = 72;
  for (const v of runtime.vehicles) {
    const d = Math.hypot(v.x - player.x, v.y - player.y);
    if (d < bestDist) {
      bestDist = d;
      best = v;
    }
  }
  if (!best) return { ok: false, reason: 'No vehicle nearby.' };

  const wasOccupied = best.driverOccupied && !best.isPlayerOwned;
  best.driverOccupied = false;
  best.aiMode = 'player';
  player.vehicleId = best.id;
  player.actionState = null;
  state.stats.carsDriven += 1;

  if (wasOccupied || best.isPolice) {
    const heatAmt = best.isPolice ? 85 : 35;
    addHeat(state, heatAmt);
    callbacks.onToast?.(`Carjacked ${best.name}! Heat rising.`);
  }
  return { ok: true, action: 'enter', vehicle: best };
}

export function performPlayerAttack(state, runtime, callbacks = {}) {
  const player = state.player;
  if (player.vehicleId || player.insidePropertyId || player.actionState) return null;
  if (player.attackCooldown > 0) return null;

  const weapon = WEAPONS.find((w) => w.id === player.weaponId) || WEAPONS[0];
  const fitnessBonus = 1 + (player.skills.fitness.level - 1) * 0.14;
  const dmg = Math.round(weapon.damage * fitnessBonus);
  player.attackCooldown = weapon.cooldown;

  if (weapon.projectile) {
    const px = player.x + Math.cos(player.angle) * 20;
    const py = player.y + Math.sin(player.angle) * 20;
    runtime.projectiles.push({
      x: px,
      y: py,
      vx: Math.cos(player.angle) * weapon.speed,
      vy: Math.sin(player.angle) * weapon.speed,
      damage: dmg,
      color: weapon.color,
      life: 0.55,
      fromPlayer: true,
      heat: weapon.heat,
    });
    spawnParticles(runtime, px, py, weapon.color, 5, 110, 0.2, 3);
    callbacks.onSfx?.('blaster');
    return { type: 'projectile', weapon };
  }

  // Melee arc check
  let hitCount = 0;
  for (const ped of runtime.peds) {
    if (ped.hp <= 0) continue;
    const dx = ped.x - player.x;
    const dy = ped.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= weapon.range) {
      damagePed(state, runtime, ped, dmg, weapon.heat, callbacks);
      ped.vx += (dx / (dist || 1)) * 180;
      ped.vy += (dy / (dist || 1)) * 180;
      hitCount += 1;
    }
  }
  spawnParticles(
    runtime,
    player.x + Math.cos(player.angle) * 24,
    player.y + Math.sin(player.angle) * 24,
    hitCount > 0 ? '#fb7185' : weapon.color,
    hitCount > 0 ? 10 : 4,
    120,
    0.24,
    3.5
  );
  callbacks.onSfx?.(hitCount > 0 ? 'hit' : 'swing');
  return { type: 'melee', hitCount, weapon };
}

function damagePed(state, runtime, ped, dmg, heatAmount, callbacks) {
  ped.hp -= dmg;
  ped.knockTimer = 0.25;
  spawnParticles(runtime, ped.x, ped.y, '#fb7185', 7, 130, 0.35, 3.5);
  if (!ped.namedId) {
    addHeat(state, heatAmount);
  }
  if (ped.hp <= 0) {
    ped.hp = 0;
    const cashDrop = 25 + Math.floor(Math.random() * 55);
    runtime.pickups.push({
      id: `cash_${entityCounter++}`,
      kind: 'cash',
      amount: cashDrop,
      x: ped.x,
      y: ped.y,
      life: 30,
    });
    if (ped.namedId) {
      // Named Sims NPCs simply recover after a quick daze
      ped.hp = ped.maxHp;
      state.relationships[ped.namedId] = Math.max(-100, (state.relationships[ped.namedId] || 0) - 30);
      callbacks.onToast?.(`${ped.name} backed off — relationship dropped!`);
    }
  }
}

export function updateWorldSimulation(state, world, runtime, input, dt, callbacks = {}) {
  const player = state.player;
  if (player.attackCooldown > 0) player.attackCooldown = Math.max(0, player.attackCooldown - dt);
  if (runtime.screenShake > 0) runtime.screenShake = Math.max(0, runtime.screenShake - dt * 18);

  // 1. Update player (in vehicle or on foot)
  if (player.vehicleId) {
    updatePlayerVehicle(state, world, runtime, input, dt, callbacks);
  } else {
    updatePlayerOnFoot(state, world, runtime, input, dt, callbacks);
  }

  // 2. Update AI vehicles & police pursuers
  updateVehiclesAI(state, world, runtime, dt, callbacks);

  // 3. Update pedestrians & pickups & projectiles & particles
  updatePeds(state, world, runtime, dt);
  updateProjectiles(state, world, runtime, dt, callbacks);
  updatePickups(state, runtime, dt, callbacks);
  updateParticles(runtime, dt);

  // 4. Update Police spawning & Heat cooldown
  updatePoliceAndHeat(state, world, runtime, dt, callbacks);

  // 5. Check Hospital / Precinct respawn
  if (player.hp <= 0) {
    respawnPlayer(state, world, runtime, 'hospital', callbacks);
  }
}

function updatePlayerOnFoot(state, world, runtime, input, dt, callbacks) {
  const player = state.player;
  if (player.actionState) return; // Busy using Sims furniture

  const mag = Math.hypot(input.moveX, input.moveY);
  const sprinting = input.sprint && player.needs.energy > 8 && mag > 0.1;
  const fitnessFactor = 1 + (player.skills.fitness.level - 1) * 0.04;
  const tiredFactor = player.needs.energy < 18 ? 0.72 : 1.0;
  const baseSpeed = (sprinting ? 235 : 155) * fitnessFactor * tiredFactor;

  const targetVx = mag > 0.05 ? input.moveX * baseSpeed : 0;
  const targetVy = mag > 0.05 ? input.moveY * baseSpeed : 0;

  player.vx += (targetVx - player.vx) * Math.min(1, dt * 14);
  player.vy += (targetVy - player.vy) * Math.min(1, dt * 14);

  if (mag > 0.08) {
    player.angle = Math.atan2(input.moveY, input.moveX);
    player.walkPhase += dt * (sprinting ? 13 : 8.5);
  }

  const nextX = player.x + player.vx * dt;
  const nextY = player.y + player.vy * dt;

  // Allow walking onto Sunset Pier over ocean!
  const onPier =
    nextX >= world.pier.x &&
    nextX <= world.pier.x + world.pier.w &&
    nextY >= world.pier.y + 10 &&
    nextY <= world.pier.y + world.pier.h - 10;

  const maxWalkX = onPier ? world.size - 32 : OCEAN_X - 18;
  const clampedX = Math.max(30, Math.min(maxWalkX, nextX));
  const clampedY = Math.max(30, Math.min(WORLD_SIZE - 30, nextY));

  if (!isPointInsideBuilding(world, clampedX, player.y, 12, player.insidePropertyId)) {
    player.x = clampedX;
  } else {
    player.vx = 0;
  }

  if (!isPointInsideBuilding(world, player.x, clampedY, 12, player.insidePropertyId)) {
    player.y = clampedY;
  } else {
    player.vy = 0;
  }

  // Seamless doorway transition for owned properties!
  for (const propId of state.home.ownedProperties) {
    const b = getPropertyBuilding(world, propId);
    if (!b) continue;
    const doorX = b.door.x;
    const doorY = b.y + b.h;
    if (player.insidePropertyId === propId) {
      if (player.y > b.interior.originY + b.interior.h + 12) {
        player.insidePropertyId = null;
        player.y = b.y + b.h + 24;
        callbacks.onToast?.(`Stepped outside ${b.name}`);
        break;
      }
    } else if (!player.insidePropertyId) {
      if (Math.abs(player.x - doorX) < 30 && Math.abs(player.y - doorY) < 22) {
        player.insidePropertyId = propId;
        player.y = b.interior.originY + b.interior.h - 28;
        callbacks.onToast?.(`Welcome inside ${b.name}`);
        break;
      }
    }
  }
}

function updatePlayerVehicle(state, world, runtime, input, dt, callbacks) {
  const player = state.player;
  const veh = getPlayerVehicle(state, runtime);
  if (!veh) {
    player.vehicleId = null;
    return;
  }

  const def = VEHICLE_TYPES[veh.typeId] || VEHICLE_TYPES.sedan;
  const drivingSkillBoost = 1 + (player.skills.driving.level - 1) * 0.04;
  const aspSpeedBoost = player.aspiration === 'driver' ? 1.15 : 1.0;
  const maxSpd = def.maxSpeed * drivingSkillBoost * aspSpeedBoost;

  // Accept either directional thumbstick OR dedicated gas/brake/steer controls!
  const fwdX = Math.cos(veh.angle);
  const fwdY = Math.sin(veh.angle);
  const rightX = -fwdY;
  const rightY = fwdX;

  let forwardInput = (input.gas ? 1 : 0) - (input.brake ? 1 : 0);
  let steerInput = 0;

  const stickMag = Math.hypot(input.moveX, input.moveY);
  if (stickMag > 0.14) {
    // Intuitive mobile top-down car steering: steer toward desired thumbstick heading OR steer left/right
    const targetAngle = Math.atan2(input.moveY, input.moveX);
    const diff = normalizeAngle(targetAngle - veh.angle);
    steerInput = Math.max(-1, Math.min(1, diff * 1.8));
    if (!input.gas && !input.brake) {
      // Pushing thumbstick automatically accelerates smoothly in mobile arcade mode!
      forwardInput = Math.abs(diff) > 2.35 ? -0.6 : Math.min(1, stickMag);
    }
  }

  let fwdSpeed = veh.vx * fwdX + veh.vy * fwdY;
  let latSpeed = veh.vx * rightX + veh.vy * rightY;

  if (forwardInput > 0) {
    fwdSpeed += def.accel * forwardInput * dt;
  } else if (forwardInput < 0) {
    if (fwdSpeed > 25) {
      fwdSpeed -= def.accel * 1.55 * dt;
    } else {
      fwdSpeed += def.accel * 0.65 * forwardInput * dt;
    }
  } else {
    fwdSpeed *= Math.pow(0.28, dt);
  }

  fwdSpeed = Math.max(-def.reverseSpeed, Math.min(maxSpd, fwdSpeed));

  const drifting = Boolean(input.drift) && Math.abs(fwdSpeed) > 120;
  veh.drifting = drifting;

  const speedFactor = Math.min(1, Math.abs(fwdSpeed) / 95);
  const reverseSign = fwdSpeed >= -5 ? 1 : -1;
  const driftTurn = drifting ? 1.32 : 1.0;
  veh.angle = normalizeAngle(
    veh.angle + steerInput * def.turnRate * driftTurn * speedFactor * reverseSign * dt
  );
  veh.steerAngle = steerInput * 0.45;

  const lateralGrip = drifting ? 0.96 : def.grip;
  latSpeed *= Math.pow(1 - lateralGrip, dt * 10);

  const nFwdX = Math.cos(veh.angle);
  const nFwdY = Math.sin(veh.angle);
  const nRightX = -nFwdY;
  const nRightY = nFwdX;

  veh.vx = nFwdX * fwdSpeed + nRightX * latSpeed;
  veh.vy = nFwdY * fwdSpeed + nRightY * latSpeed;

  const nextX = Math.max(36, Math.min(OCEAN_X - 24, veh.x + veh.vx * dt));
  const nextY = Math.max(36, Math.min(WORLD_SIZE - 36, veh.y + veh.vy * dt));

  const hitBldg = isPointInsideBuilding(world, nextX, nextY, 18);
  if (hitBldg) {
    const impactSpeed = Math.hypot(veh.vx, veh.vy);
    veh.vx *= -0.35;
    veh.vy *= -0.35;
    if (impactSpeed > 180) {
      veh.hp = Math.max(10, veh.hp - Math.round(impactSpeed * 0.04));
      runtime.screenShake = Math.min(8, impactSpeed * 0.02);
      spawnParticles(runtime, veh.x, veh.y, '#fbbf24', 8, 140, 0.3, 3.5);
      callbacks.onSfx?.('crash');
      callbacks.onHaptic?.('medium');
    }
  } else {
    veh.x = nextX;
    veh.y = nextY;
  }

  // Skidmarks & drift smoke
  if (drifting || Math.abs(latSpeed) > 85) {
    if (runtime.skidmarks.length > 220) runtime.skidmarks.shift();
    runtime.skidmarks.push({
      x: veh.x - nFwdX * 16,
      y: veh.y - nFwdY * 16,
      angle: veh.angle,
      alpha: 0.45,
    });
    if (Math.random() < 0.5) {
      spawnParticles(runtime, veh.x - nFwdX * 18, veh.y - nFwdY * 18, 'rgba(241,245,249,0.7)', 1, 35, 0.35, 5);
    }
  }

  const totalSpd = Math.hypot(veh.vx, veh.vy);
  state.stats.milesDriven += (totalSpd * dt) / 160;
  if (totalSpd > 260 && Math.random() < dt * 1.2) {
    grantSkillXp(state, 'driving', 4);
  }

  // Check collisions with pedestrians & other vehicles
  if (totalSpd > 110) {
    for (const ped of runtime.peds) {
      if (ped.hp <= 0) continue;
      if (Math.hypot(ped.x - veh.x, ped.y - veh.y) < 26) {
        damagePed(state, runtime, ped, 45, 50, callbacks);
        ped.vx = veh.vx * 0.7;
        ped.vy = veh.vy * 0.7;
        callbacks.onHaptic?.('heavy');
      }
    }
    for (const other of runtime.vehicles) {
      if (other.id === veh.id) continue;
      const dx = other.x - veh.x;
      const dy = other.y - veh.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0 && dist < 34) {
        const nx = dx / dist;
        const ny = dy / dist;
        other.vx += nx * totalSpd * 0.65;
        other.vy += ny * totalSpd * 0.65;
        veh.vx *= 0.65;
        veh.vy *= 0.65;
        if (other.isPolice) addHeat(state, 40);
        spawnParticles(runtime, (veh.x + other.x) / 2, (veh.y + other.y) / 2, '#fbbf24', 6, 130, 0.25, 3);
        callbacks.onSfx?.('crash');
      }
    }
  }

  veh.headlightsOn = state.timeOfDay >= 18.2 || state.timeOfDay <= 6.2;
  player.x = veh.x;
  player.y = veh.y;
  player.angle = veh.angle;

  // Auto-trigger BayMotors respray bay if driving into resprayPad with Heat!
  if (
    state.player.stars > 0 &&
    veh.x >= world.resprayPad.x &&
    veh.x <= world.resprayPad.x + world.resprayPad.w &&
    veh.y >= world.resprayPad.y &&
    veh.y <= world.resprayPad.y + world.resprayPad.h
  ) {
    const res = resprayAtAutoShop(state, runtime);
    if (res.ok) {
      callbacks.onToast?.('BayMotors Respray complete! Wanted Heat cleared (-$150).');
      callbacks.onSfx?.('cash');
    }
  }
}

function updateVehiclesAI(state, world, runtime, dt, callbacks) {
  const player = state.player;
  for (const v of runtime.vehicles) {
    if (v.aiMode === 'player') continue;

    if (v.aiMode === 'cruise') {
      if (v.cruiseAxis === 'x') {
        v.angle = v.cruiseDir > 0 ? 0 : Math.PI;
        v.vx = v.cruiseDir * v.cruiseSpeed;
        v.vy = 0;
        v.x += v.vx * dt;
        if (v.x > BEACH_X - 80) v.x = 120;
        if (v.x < 100) v.x = BEACH_X - 100;
      } else {
        v.angle = v.cruiseDir > 0 ? Math.PI / 2 : -Math.PI / 2;
        v.vx = 0;
        v.vy = v.cruiseDir * v.cruiseSpeed;
        v.y += v.vy * dt;
        if (v.y > WORLD_SIZE - 120) v.y = 120;
        if (v.y < 100) v.y = WORLD_SIZE - 140;
      }
      v.headlightsOn = state.timeOfDay >= 18.2 || state.timeOfDay <= 6.2;
    } else if (v.aiMode === 'police_chase') {
      v.sirenOn = true;
      v.headlightsOn = true;
      const dx = player.x - v.x;
      const dy = player.y - v.y;
      const dist = Math.hypot(dx, dy);
      const desired = Math.atan2(dy, dx);
      const diff = normalizeAngle(desired - v.angle);
      v.angle = normalizeAngle(v.angle + Math.max(-2.7, Math.min(2.7, diff * 2.5)) * dt);
      const chaseSpeed = dist > 260 ? 350 : 285;
      v.vx = Math.cos(v.angle) * chaseSpeed;
      v.vy = Math.sin(v.angle) * chaseSpeed;

      const nx = Math.max(40, Math.min(OCEAN_X - 24, v.x + v.vx * dt));
      const ny = Math.max(40, Math.min(WORLD_SIZE - 40, v.y + v.vy * dt));
      if (!isPointInsideBuilding(world, nx, ny, 18)) {
        v.x = nx;
        v.y = ny;
      } else {
        // Slide around obstacle
        v.angle = normalizeAngle(v.angle + 1.3 * dt);
      }

      if (dist < 42 && !player.insidePropertyId) {
        if (player.vehicleId) {
          const pVeh = getPlayerVehicle(state, runtime);
          const pSpd = pVeh ? Math.hypot(pVeh.vx, pVeh.vy) : 0;
          if (pSpd < 75) {
            runtime.arrestProgress += dt;
          }
        } else {
          player.hp = Math.max(0, player.hp - 14 * dt);
          runtime.arrestProgress += dt * 0.8;
        }
        if (runtime.arrestProgress >= 2.1) {
          respawnPlayer(state, world, runtime, 'precinct', callbacks);
        }
      }
    } else {
      // Parked damping
      v.vx *= Math.pow(0.08, dt);
      v.vy *= Math.pow(0.08, dt);
      v.x = Math.max(36, Math.min(OCEAN_X - 24, v.x + v.vx * dt));
      v.y = Math.max(36, Math.min(WORLD_SIZE - 36, v.y + v.vy * dt));
    }
  }
}

function updatePeds(state, world, runtime, dt) {
  for (const ped of runtime.peds) {
    if (ped.hp <= 0) continue;
    if (ped.knockTimer > 0) {
      ped.knockTimer -= dt;
      ped.x = Math.max(30, Math.min(OCEAN_X - 18, ped.x + ped.vx * dt));
      ped.y = Math.max(30, Math.min(WORLD_SIZE - 30, ped.y + ped.vy * dt));
      ped.vx *= Math.pow(0.04, dt);
      ped.vy *= Math.pow(0.04, dt);
      continue;
    }

    if (ped.namedId) {
      // Named NPCs linger near their hangout spot
      const distHome = Math.hypot(ped.homeX - ped.x, ped.homeY - ped.y);
      if (distHome > 24) {
        ped.angle = Math.atan2(ped.homeY - ped.y, ped.homeX - ped.x);
        ped.x += Math.cos(ped.angle) * 45 * dt;
        ped.y += Math.sin(ped.angle) * 45 * dt;
        ped.walkPhase += dt * 6;
      }
      continue;
    }

    ped.wanderTimer -= dt;
    if (ped.wanderTimer <= 0) {
      ped.wanderTimer = 2 + Math.random() * 3;
      ped.angle = Math.random() * Math.PI * 2;
    }
    const spd = 46;
    const nx = ped.x + Math.cos(ped.angle) * spd * dt;
    const ny = ped.y + Math.sin(ped.angle) * spd * dt;
    if (
      nx > 40 &&
      nx < OCEAN_X - 24 &&
      ny > 40 &&
      ny < WORLD_SIZE - 40 &&
      !isPointInsideBuilding(world, nx, ny, 11)
    ) {
      ped.x = nx;
      ped.y = ny;
      ped.walkPhase += dt * 6;
    } else {
      ped.angle += Math.PI * 0.75;
    }
  }
}

function updateProjectiles(state, world, runtime, dt, callbacks) {
  for (let i = runtime.projectiles.length - 1; i >= 0; i--) {
    const p = runtime.projectiles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    let remove = p.life <= 0 || isPointInsideBuilding(world, p.x, p.y, 4);

    if (!remove && p.fromPlayer) {
      for (const ped of runtime.peds) {
        if (ped.hp <= 0) continue;
        if (Math.hypot(ped.x - p.x, ped.y - p.y) < 18) {
          damagePed(state, runtime, ped, p.damage, p.heat, callbacks);
          remove = true;
          break;
        }
      }
    }
    if (remove) runtime.projectiles.splice(i, 1);
  }
}

function updatePickups(state, runtime, dt, callbacks) {
  for (let i = runtime.pickups.length - 1; i >= 0; i--) {
    const item = runtime.pickups[i];
    item.life -= dt;
    if (Math.hypot(item.x - state.player.x, item.y - state.player.y) < 34) {
      if (item.kind === 'cash') {
        const gain = Math.round(item.amount * (state.player.moodMultiplier || 1));
        state.player.cash += gain;
        state.player.totalEarned += gain;
        callbacks.onToast?.(`Picked up +$${gain}`);
        callbacks.onSfx?.('cash');
      }
      runtime.pickups.splice(i, 1);
      continue;
    }
    if (item.life <= 0) runtime.pickups.splice(i, 1);
  }
}

function updateParticles(runtime, dt) {
  for (let i = runtime.particles.length - 1; i >= 0; i--) {
    const p = runtime.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.pow(0.15, dt);
    p.vy *= Math.pow(0.15, dt);
    p.life -= dt;
    if (p.life <= 0) runtime.particles.splice(i, 1);
  }
}

function updatePoliceAndHeat(state, world, runtime, dt, callbacks) {
  const player = state.player;
  if (player.stars <= 0) {
    if (player.heat > 0) {
      player.heat = Math.max(0, player.heat - dt * 12);
    }
    return;
  }

  const desiredCops = Math.min(4, player.stars);
  const activeCops = runtime.vehicles.filter((v) => v.isPolice && v.aiMode === 'police_chase');

  // Check if any police car has line-of-sight (< 460px) and player isn't indoors
  const seenByPolice =
    !player.insidePropertyId &&
    activeCops.some((c) => Math.hypot(c.x - player.x, c.y - player.y) < 480);

  if (seenByPolice) {
    player.heatCooldown = Math.max(player.heatCooldown, 10 + player.stars * 2);
  } else {
    const indoorsMultiplier = player.insidePropertyId && player.stars <= 2 ? 2.4 : 1.0;
    player.heatCooldown -= dt * indoorsMultiplier;
    if (player.heatCooldown <= 0) {
      clearHeat(state, runtime, false);
      callbacks.onToast?.('Escaped Solaria Bay PD! Heat cleared.');
      callbacks.onSfx?.('success');
      return;
    }
  }

  // Spawn police interceptors if fewer than desired
  runtime.policeSpawnTimer -= dt;
  if (activeCops.length < desiredCops && runtime.policeSpawnTimer <= 0) {
    runtime.policeSpawnTimer = 3.2;
    // Reuse a non-player police car if one exists far away, or spawn fresh on road
    const angle = Math.random() * Math.PI * 2;
    const sx = Math.max(120, Math.min(OCEAN_X - 120, player.x + Math.cos(angle) * 580));
    const sy = Math.max(120, Math.min(WORLD_SIZE - 120, player.y + Math.sin(angle) * 580));
    if (!isPointInsideBuilding(world, sx, sy, 24)) {
      runtime.vehicles.push(
        makeVehicle('police', sx, sy, Math.atan2(player.y - sy, player.x - sx), {
          aiMode: 'police_chase',
          sirenOn: true,
        })
      );
    }
  }
}

export function respawnPlayer(state, world, runtime, kind = 'hospital', callbacks = {}) {
  const b = world.landmarks[kind] || world.landmarks.hospital;
  const fine = Math.min(state.player.cash, kind === 'precinct' ? 120 : 75);
  state.player.cash -= fine;
  state.player.hp = state.player.maxHp;
  state.player.vehicleId = null;
  state.player.insidePropertyId = null;
  state.player.actionState = null;
  state.player.x = b.door.x;
  state.player.y = b.door.y + 24;
  state.player.needs.energy = Math.max(state.player.needs.energy, 65);
  state.player.needs.hunger = Math.max(state.player.needs.hunger, 55);
  clearHeat(state, runtime, false);
  const label = kind === 'precinct' ? 'Busted by SBPD' : 'Treated at Coast Med';
  callbacks.onToast?.(`${label}! Paid $${fine} fee.`);
  callbacks.onHaptic?.('heavy');
}

export function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
