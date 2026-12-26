import { FLOOR_STYLES, PROPERTIES } from './constants.js';
import { getFurnitureDef, grantSkillXp } from './state.js';

export function clampNeed(val) {
  return Math.max(0, Math.min(100, val));
}

export function getFurnitureFootprint(def, rot = 0) {
  const rotated = Math.abs(rot) % 2 === 1;
  return {
    w: rotated ? def.h : def.w,
    h: rotated ? def.w : def.h,
  };
}

export function computeHomeComfortAura(state, propertyId) {
  const propDef = PROPERTIES[propertyId];
  const propState = state.home.properties[propertyId];
  if (!propDef || !propState) return 0;
  let aura = propDef.comfortBonus || 0;
  for (const item of propState.furniture) {
    const def = getFurnitureDef(item.defId);
    if (def?.comfortAura) {
      aura += def.comfortAura;
    }
  }
  return Math.min(40, aura);
}

export function tickNeeds(state, dtSeconds, isSprinting = false, isInVehicle = false) {
  const needs = state.player.needs;
  // Balanced decay rates so Sims life management feels engaging, never annoying
  const energyDrain = isSprinting ? 1.55 : isInVehicle ? 0.24 : 0.34;
  const hungerDrain = 0.28;
  const hygieneDrain = isSprinting ? 0.48 : 0.22;
  const funDrain = isInVehicle ? 0.08 : 0.26;
  const socialDrain = 0.20;

  needs.energy = clampNeed(needs.energy - energyDrain * dtSeconds);
  needs.hunger = clampNeed(needs.hunger - hungerDrain * dtSeconds);
  needs.hygiene = clampNeed(needs.hygiene - hygieneDrain * dtSeconds);
  needs.fun = clampNeed(needs.fun - funDrain * dtSeconds);
  needs.social = clampNeed(needs.social - socialDrain * dtSeconds);

  if (state.player.insidePropertyId) {
    const aura = computeHomeComfortAura(state, state.player.insidePropertyId);
    needs.comfort = clampNeed(needs.comfort + (0.6 + aura * 0.06) * dtSeconds);
  } else {
    needs.comfort = clampNeed(needs.comfort - 0.14 * dtSeconds);
  }

  // Recompute Moodlets & Productivity Multiplier
  const moodlets = [];
  if (needs.energy >= 75 && needs.hunger >= 65 && needs.hygiene >= 65 && needs.fun >= 65) {
    moodlets.push({ id: 'inspired', label: 'Thriving (+25% Cash & XP)', tone: 'positive' });
  }
  if (needs.hygiene >= 82) {
    moodlets.push({ id: 'fresh', label: 'Fresh & Sharp', tone: 'positive' });
  }
  if (needs.comfort >= 80 && state.player.insidePropertyId) {
    moodlets.push({ id: 'cozy', label: 'Designer Sanctuary', tone: 'positive' });
  }
  if (needs.energy < 22) {
    moodlets.push({ id: 'exhausted', label: 'Exhausted (Rest Soon)', tone: 'warning' });
  }
  if (needs.hunger < 22) {
    moodlets.push({ id: 'hungry', label: 'Starving', tone: 'warning' });
  }
  if (needs.hygiene < 22) {
    moodlets.push({ id: 'grimy', label: 'Street Grimy', tone: 'warning' });
  }
  if (needs.social < 20) {
    moodlets.push({ id: 'lonely', label: 'Needs Hangout', tone: 'warning' });
  }

  const avg =
    (needs.energy + needs.hunger + needs.hygiene + needs.fun + needs.social + needs.comfort) / 6;

  let multiplier = 1.0;
  if (moodlets.some((m) => m.id === 'inspired')) multiplier = 1.25;
  else if (avg >= 70) multiplier = 1.12;
  else if (avg < 32) multiplier = 0.85;

  state.player.moodlets = moodlets;
  state.player.moodMultiplier = multiplier;
  return avg;
}

export function getAverageNeeds(state) {
  const n = state.player.needs;
  return (n.energy + n.hunger + n.hygiene + n.fun + n.social + n.comfort) / 6;
}

export function canPlaceFurniture(state, propertyId, defId, gx, gy, rot = 0, ignoreUid = null) {
  const propDef = PROPERTIES[propertyId];
  const propState = state.home.properties[propertyId];
  const def = getFurnitureDef(defId);
  if (!propDef || !propState || !def) return { ok: false, reason: 'Invalid property or item.' };

  const fp = getFurnitureFootprint(def, rot);
  if (gx < 0 || gy < 0 || gx + fp.w > propDef.cols || gy + fp.h > propDef.rows) {
    return { ok: false, reason: 'Out of room bounds.' };
  }

  // Keep south doorway tile unobstructed!
  const doorTileX = Math.floor(propDef.cols / 2);
  const doorTileY = propDef.rows - 1;
  if (
    !def.walkable &&
    gx <= doorTileX &&
    gx + fp.w > doorTileX &&
    gy <= doorTileY &&
    gy + fp.h > doorTileY
  ) {
    return { ok: false, reason: 'Cannot block front doorway.' };
  }

  for (const existing of propState.furniture) {
    if (ignoreUid && existing.uid === ignoreUid) continue;
    const exDef = getFurnitureDef(existing.defId);
    if (!exDef) continue;
    // Walkable rugs can share tiles with non-rugs
    if (Boolean(def.walkable) !== Boolean(exDef.walkable)) continue;
    const exFp = getFurnitureFootprint(exDef, existing.rot);
    const overlaps =
      gx < existing.gx + exFp.w &&
      gx + fp.w > existing.gx &&
      gy < existing.gy + exFp.h &&
      gy + fp.h > existing.gy;
    if (overlaps) {
      return { ok: false, reason: `Overlaps ${exDef.name}.` };
    }
  }
  return { ok: true };
}

export function buyAndPlaceFurniture(state, propertyId, defId, gx, gy, rot = 0) {
  const def = getFurnitureDef(defId);
  if (!def) return { ok: false, reason: 'Unknown catalog item.' };
  if (!state.home.ownedProperties.includes(propertyId)) {
    return { ok: false, reason: 'You do not own this property yet.' };
  }
  if (state.player.cash < def.price) {
    return { ok: false, reason: `Need $${def.price} cash.` };
  }
  const check = canPlaceFurniture(state, propertyId, defId, gx, gy, rot);
  if (!check.ok) return check;

  state.player.cash -= def.price;
  const uid = `f_${state.home.nextUid++}`;
  state.home.properties[propertyId].furniture.push({ uid, defId, gx, gy, rot: rot % 4 });
  state.storyProgress.boughtFurnitureCount = (state.storyProgress.boughtFurnitureCount || 0) + 1;
  return { ok: true, uid, itemName: def.name };
}

export function rotateFurnitureItem(state, propertyId, uid) {
  const propState = state.home.properties[propertyId];
  if (!propState) return { ok: false, reason: 'Property not found.' };
  const item = propState.furniture.find((f) => f.uid === uid);
  if (!item) return { ok: false, reason: 'Item not found.' };
  const nextRot = (item.rot + 1) % 4;
  const check = canPlaceFurniture(state, propertyId, item.defId, item.gx, item.gy, nextRot, uid);
  if (!check.ok) return check;
  item.rot = nextRot;
  return { ok: true, rot: nextRot };
}

export function moveFurnitureItem(state, propertyId, uid, gx, gy) {
  const propState = state.home.properties[propertyId];
  if (!propState) return { ok: false, reason: 'Property not found.' };
  const item = propState.furniture.find((f) => f.uid === uid);
  if (!item) return { ok: false, reason: 'Item not found.' };
  const check = canPlaceFurniture(state, propertyId, item.defId, gx, gy, item.rot, uid);
  if (!check.ok) return check;
  item.gx = gx;
  item.gy = gy;
  return { ok: true };
}

export function sellFurnitureItem(state, propertyId, uid) {
  const propState = state.home.properties[propertyId];
  if (!propState) return { ok: false, reason: 'Property not found.' };
  const idx = propState.furniture.findIndex((f) => f.uid === uid);
  if (idx === -1) return { ok: false, reason: 'Item not found.' };
  const [removed] = propState.furniture.splice(idx, 1);
  const def = getFurnitureDef(removed.defId);
  const refund = Math.round((def?.price || 100) * 0.8);
  state.player.cash += refund;
  return { ok: true, refund, itemName: def?.name || 'Item' };
}

export function setPropertyFloorStyle(state, propertyId, styleId) {
  const propState = state.home.properties[propertyId];
  const style = FLOOR_STYLES.find((s) => s.id === styleId);
  if (!propState || !style) return { ok: false, reason: 'Invalid floor style.' };
  if (propState.floorStyle === styleId) return { ok: true, cost: 0 };
  if (state.player.cash < style.price) {
    return { ok: false, reason: `Need $${style.price} for ${style.name}.` };
  }
  state.player.cash -= style.price;
  propState.floorStyle = styleId;
  return { ok: true, cost: style.price, styleName: style.name };
}

export function buyProperty(state, propertyId) {
  const def = PROPERTIES[propertyId];
  if (!def) return { ok: false, reason: 'Unknown property.' };
  if (state.home.ownedProperties.includes(propertyId)) {
    state.home.primaryPropertyId = propertyId;
    return { ok: true, alreadyOwned: true };
  }
  if (state.player.cash < def.price) {
    return { ok: false, reason: `Need $${def.price} to buy ${def.name}.` };
  }
  state.player.cash -= def.price;
  state.home.ownedProperties.push(propertyId);
  state.home.primaryPropertyId = propertyId;
  return { ok: true, purchased: true, name: def.name };
}

export function applyFurnitureRewards(state, def) {
  if (!def) return { cash: 0, skillResult: null };
  const aspRestoreBoost = state.player.aspiration === 'architect' ? 1.2 : 1.0;
  const needs = state.player.needs;

  if (def.restores) {
    for (const [key, amount] of Object.entries(def.restores)) {
      if (key in needs) {
        needs[key] = clampNeed(needs[key] + amount * aspRestoreBoost);
      }
    }
  }
  if (def.costs) {
    for (const [key, amount] of Object.entries(def.costs)) {
      if (key in needs) {
        needs[key] = clampNeed(needs[key] - amount);
      }
    }
  }

  let cash = 0;
  if (def.cashReward) {
    const hustleLevel = state.player.skills.hustle.level;
    const bonus = 1 + (hustleLevel - 1) * 0.12;
    const aspCash = state.player.aspiration === 'mogul' ? 1.15 : 1.0;
    cash = Math.round(def.cashReward * bonus * state.player.moodMultiplier * aspCash);
    state.player.cash += cash;
    state.player.totalEarned += cash;
  }

  if (def.heatClear && state.player.heat > 0) {
    state.player.heat = Math.max(0, state.player.heat - def.heatClear);
    state.player.stars = Math.min(5, Math.floor(state.player.heat / 90));
  }

  let skillResult = null;
  if (def.skill && def.skillXp) {
    skillResult = grantSkillXp(state, def.skill, def.skillXp);
  }

  state.storyProgress.usedHomeItem = true;
  return { cash, skillResult };
}

export function getRelationshipTier(score) {
  if (score >= 70) return 'Bestie & Crew';
  if (score >= 35) return 'Close Friend';
  if (score >= 10) return 'Acquaintance';
  if (score > -20) return 'Neutral';
  return 'Rival';
}

export function interactWithNpc(state, npcDef, actionType) {
  const rel = state.relationships[npcDef.id] ?? 0;
  const charismaBonus = Math.floor((state.player.skills.charisma.level - 1) * 2.5);
  const aspSocialBoost = state.player.aspiration === 'icon' ? 1.35 : 1.0;

  let deltaRel = 0;
  let socialGain = 18;
  let funGain = 10;
  let cashDelta = 0;
  let reply = '';

  if (actionType === 'chat') {
    deltaRel = 8 + charismaBonus;
    reply = `${npcDef.name}: "Always good catching up around ${npcDef.district}."`;
  } else if (actionType === 'joke') {
    deltaRel = 11 + charismaBonus;
    funGain = 22;
    reply = `${npcDef.name} laughs: "Okay, that was actually hilarious!"`;
  } else if (actionType === 'tip') {
    if (state.player.cash < 50) {
      return { ok: false, reason: 'Need $50 cash to buy a round/gift.' };
    }
    cashDelta = -50;
    deltaRel = 20 + charismaBonus;
    socialGain = 28;
    reply = `${npcDef.name}: "Appreciate the gift! Remember me when jobs drop."`;
  } else if (actionType === 'hustle_pitch') {
    if (rel < 25) {
      deltaRel = -4;
      socialGain = 8;
      reply = `${npcDef.name}: "Build a little more trust first, then talk business."`;
    } else {
      const hustlePay = Math.round((85 + state.player.skills.charisma.level * 20) * state.player.moodMultiplier);
      cashDelta = hustlePay;
      deltaRel = 6;
      reply = `${npcDef.name}: "Solid connect — here's $${hustlePay} finder's fee."`;
    }
  } else if (actionType === 'taunt') {
    deltaRel = -18;
    funGain = 14;
    socialGain = 10;
    reply = `${npcDef.name}: "Watch your rearview mirror in Solaria Bay."`;
  }

  state.relationships[npcDef.id] = Math.max(-100, Math.min(100, rel + deltaRel));
  state.player.cash += cashDelta;
  if (cashDelta > 0) state.player.totalEarned += cashDelta;
  state.player.needs.social = clampNeed(state.player.needs.social + socialGain * aspSocialBoost);
  state.player.needs.fun = clampNeed(state.player.needs.fun + funGain);

  const skillResult = grantSkillXp(state, 'charisma', actionType === 'taunt' ? 10 : 22);
  return {
    ok: true,
    reply,
    newScore: state.relationships[npcDef.id],
    tier: getRelationshipTier(state.relationships[npcDef.id]),
    cashDelta,
    skillResult,
  };
}
