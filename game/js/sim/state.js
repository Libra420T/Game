import {
  FURNITURE_CATALOG,
  NPC_ROSTER,
  PROPERTIES,
  STORY_CHAPTERS,
} from './constants.js';

export const SAVE_VERSION = 1;

export function createInitialFurniture(propertyId) {
  if (propertyId === 'studio') {
    return [
      { uid: 'f_bed_1', defId: 'futon', gx: 0, gy: 0, rot: 0 },
      { uid: 'f_fridge_1', defId: 'mini_fridge', gx: 6, gy: 0, rot: 0 },
      { uid: 'f_shower_1', defId: 'shower', gx: 7, gy: 0, rot: 0 },
      { uid: 'f_tv_1', defId: 'oled_tv', gx: 3, gy: 0, rot: 0 },
      { uid: 'f_plant_1', defId: 'palm_plant', gx: 0, gy: 5, rot: 0 },
      { uid: 'f_rug_1', defId: 'plush_rug', gx: 3, gy: 3, rot: 0 },
    ];
  }
  if (propertyId === 'loft') {
    return [
      { uid: 'f_loft_bed', defId: 'king_bed', gx: 0, gy: 0, rot: 0 },
      { uid: 'f_loft_shower', defId: 'shower', gx: 8, gy: 0, rot: 0 },
      { uid: 'f_loft_stove', defId: 'chef_stove', gx: 5, gy: 0, rot: 0 },
    ];
  }
  return [
    { uid: 'f_ph_bed', defId: 'king_bed', gx: 0, gy: 0, rot: 0 },
    { uid: 'f_ph_shower', defId: 'shower', gx: 9, gy: 0, rot: 0 },
    { uid: 'f_ph_synth', defId: 'synth_deck', gx: 4, gy: 0, rot: 0 },
    { uid: 'f_ph_rug', defId: 'plush_rug', gx: 4, gy: 3, rot: 0 },
  ];
}

export function createInitialState(profile = {}) {
  const playerName = (profile.name || 'Alex Vega').trim().slice(0, 20) || 'Alex Vega';
  const skin = profile.skin || 'golden_tan';
  const hair = profile.hair || 'fade';
  const outfit = profile.outfit || 'resort';
  const aspiration = profile.aspiration || 'mogul';

  const relationships = {};
  for (const npc of NPC_ROSTER) {
    relationships[npc.id] = npc.id === 'maya' ? 20 : 8;
  }

  return {
    version: SAVE_VERSION,
    created: true,
    day: 1,
    timeOfDay: 9.25, // 0..24 hours (starts 9:15 AM coastal morning)
    weather: 'clear', // 'clear' | 'rain'
    weatherTimer: 95,
    player: {
      name: playerName,
      skin,
      hair,
      outfit,
      aspiration,
      x: 710,
      y: 740,
      angle: Math.PI / 2,
      vx: 0,
      vy: 0,
      hp: 100,
      maxHp: 100,
      cash: 850,
      totalEarned: 850,
      weaponId: 'fists',
      ownedWeapons: ['fists', 'bat', 'pulse'],
      insidePropertyId: 'studio',
      vehicleId: null,
      heat: 0, // 0..500
      stars: 0,
      heatCooldown: 0,
      actionState: null, // { type, label, timer, total, itemUid, onComplete }
      attackCooldown: 0,
      walkPhase: 0,
      needs: {
        energy: 86,
        hunger: 78,
        hygiene: 82,
        fun: 74,
        social: 68,
        comfort: 80,
      },
      skills: {
        driving: { level: 1, xp: 0 },
        fitness: { level: 1, xp: 0 },
        charisma: { level: 1, xp: 0 },
        cooking: { level: 1, xp: 0 },
        hustle: { level: 1, xp: 0 },
      },
      moodlets: [],
      moodMultiplier: 1.0,
    },
    home: {
      primaryPropertyId: 'studio',
      ownedProperties: ['studio'],
      properties: {
        studio: {
          floorStyle: 'oak',
          furniture: createInitialFurniture('studio'),
        },
        loft: {
          floorStyle: 'slate',
          furniture: createInitialFurniture('loft'),
        },
        penthouse: {
          floorStyle: 'marble',
          furniture: createInitialFurniture('penthouse'),
        },
      },
      nextUid: 100,
      ownedGarageVehicleType: 'coupe',
    },
    relationships,
    storyIndex: 0,
    storyProgress: {
      usedHomeItem: false,
      openedPhone: false,
      completedGig: false,
      gainedHeat: false,
      clearedHeat: false,
      boughtFurnitureCount: 0,
      completedVault: false,
    },
    activeMission: null,
    missionsCompleted: 0,
    radioStation: 'baywave',
    settings: {
      musicVolume: 0.45,
      sfxVolume: 0.75,
      haptics: true,
      performance: {
        preset: 'auto',
        graphicsQuality: 'auto',
        targetFps: 'auto',
        resolutionScale: 'auto',
        showFpsHud: false,
      },
    },
    stats: {
      carsDriven: 0,
      milesDriven: 0,
      gigsFinished: 0,
      heistsPulled: 0,
      topStarsSurvived: 0,
    },
    feedLog: [
      {
        time: '09:15',
        sender: 'Maya Lin',
        text: 'Welcome to Solaria Bay! Left your Palm GT Coupe parked outside Palms Studio.',
      },
    ],
  };
}

export function getFurnitureDef(defId) {
  return FURNITURE_CATALOG.find((item) => item.id === defId) || null;
}

export function serializeSave(state) {
  // Strip transient simulation fields while keeping full player, home, skills, story, and settings
  const clone = JSON.parse(JSON.stringify(state));
  if (clone.player) {
    clone.player.actionState = null;
    clone.player.vehicleId = null;
    clone.player.vx = 0;
    clone.player.vy = 0;
  }
  return JSON.stringify(clone);
}

export function deserializeSave(rawJson) {
  if (!rawJson || typeof rawJson !== 'string') return null;
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || !parsed.player || !parsed.home) {
      return null;
    }
    const base = createInitialState({
      name: parsed.player.name,
      skin: parsed.player.skin,
      hair: parsed.player.hair,
      outfit: parsed.player.outfit,
      aspiration: parsed.player.aspiration,
    });
    const merged = {
      ...base,
      ...parsed,
      player: {
        ...base.player,
        ...parsed.player,
        needs: { ...base.player.needs, ...(parsed.player.needs || {}) },
        skills: { ...base.player.skills, ...(parsed.player.skills || {}) },
        actionState: null,
        vehicleId: null,
      },
      home: {
        ...base.home,
        ...parsed.home,
        properties: {
          studio: { ...base.home.properties.studio, ...(parsed.home.properties?.studio || {}) },
          loft: { ...base.home.properties.loft, ...(parsed.home.properties?.loft || {}) },
          penthouse: { ...base.home.properties.penthouse, ...(parsed.home.properties?.penthouse || {}) },
        },
      },
      relationships: { ...base.relationships, ...(parsed.relationships || {}) },
      storyProgress: { ...base.storyProgress, ...(parsed.storyProgress || {}) },
      settings: {
        ...base.settings,
        ...(parsed.settings || {}),
        performance: {
          ...base.settings.performance,
          ...(parsed.settings?.performance || {}),
        },
      },
      stats: { ...base.stats, ...(parsed.stats || {}) },
    };
    if (merged.storyIndex > STORY_CHAPTERS.length) {
      merged.storyIndex = STORY_CHAPTERS.length;
    }
    return merged;
  } catch {
    return null;
  }
}

export function grantSkillXp(state, skillKey, amount) {
  const skill = state.player.skills[skillKey];
  if (!skill || amount <= 0) return null;
  const moodBoost = state.player.moodMultiplier || 1;
  const aspBoost =
    skillKey === 'charisma' && state.player.aspiration === 'icon' ? 1.35 : 1;
  const finalAmount = Math.round(amount * moodBoost * aspBoost);
  skill.xp += finalAmount;
  let leveledUp = false;
  while (skill.xp >= skill.level * 100 && skill.level < 10) {
    skill.xp -= skill.level * 100;
    skill.level += 1;
    leveledUp = true;
  }
  return { skillKey, gained: finalAmount, leveledUp, newLevel: skill.level };
}
