import { STORY_CHAPTERS } from './constants.js';
import { grantSkillXp } from './state.js';

export const GIG_TEMPLATES = [
  {
    id: 'gig_delivery',
    title: 'TurboBean Express Drop',
    kind: 'goto',
    fromLandmark: 'turbobean',
    toLandmark: 'club_helios',
    timeLimit: 75,
    baseCash: 260,
    skill: 'driving',
    xp: 28,
    heatAdded: 0,
    description: 'Deliver hot artisan espresso crates from Downtown to Club Helios before time expires.',
  },
  {
    id: 'gig_rideshare',
    title: 'VIP Coastal Rideshare',
    kind: 'goto',
    fromLandmark: 'diner_247',
    toLandmark: 'prop_penthouse',
    timeLimit: 70,
    baseCash: 310,
    skill: 'driving',
    xp: 32,
    heatAdded: 0,
    description: 'Drive a VIP diner guest up Oceanfront Strip to the Penthouse.',
  },
  {
    id: 'gig_repo',
    title: 'Sunset Pier Repo Run',
    kind: 'goto',
    fromLandmark: 'marina_office',
    toLandmark: 'baymotors',
    timeLimit: 80,
    baseCash: 440,
    skill: 'hustle',
    xp: 38,
    heatAdded: 65,
    description: 'Grab the delinquent asset at the Marina and haul back to BayMotors.',
  },
  {
    id: 'gig_vault',
    title: 'Solaria Arcade Vault Job',
    kind: 'heist',
    toLandmark: 'arcade_vault',
    escapeLandmark: 'prop_studio',
    timeLimit: 110,
    baseCash: 1250,
    skill: 'hustle',
    xp: 75,
    heatAdded: 210,
    description: 'Crack the Arcade Vault in Neon Downtown and lose the 3-Star chase back home!',
  },
];

export function createMissionFromTemplate(world, templateId) {
  const tpl = GIG_TEMPLATES.find((g) => g.id === templateId) || GIG_TEMPLATES[0];
  const destBuilding = world.landmarks[tpl.toLandmark];
  const escapeBuilding = tpl.escapeLandmark ? world.landmarks[tpl.escapeLandmark] : null;
  const target = destBuilding?.door || { x: 1620, y: 1620 };
  const escapeTarget = escapeBuilding?.door || { x: 710, y: 840 };

  return {
    id: `${tpl.id}_${Date.now()}`,
    tplId: tpl.id,
    title: tpl.title,
    kind: tpl.kind,
    phase: tpl.kind === 'heist' ? 'infiltrate' : 'deliver', // 'infiltrate' -> 'hack' -> 'escape'
    targetX: target.x,
    targetY: target.y,
    escapeX: escapeTarget.x,
    escapeY: escapeTarget.y,
    timeLeft: tpl.timeLimit,
    baseCash: tpl.baseCash,
    skill: tpl.skill,
    xp: tpl.xp,
    heatAdded: tpl.heatAdded,
    description: tpl.description,
  };
}

export function startGig(state, world, templateId) {
  if (state.activeMission) {
    return { ok: false, reason: 'Already on an active gig. Finish or cancel it first!' };
  }
  const mission = createMissionFromTemplate(world, templateId);
  state.activeMission = mission;
  return { ok: true, mission };
}

export function cancelActiveMission(state) {
  state.activeMission = null;
}

export function calculatePayout(state, baseCash) {
  const hustleBoost = 1 + (state.player.skills.hustle.level - 1) * 0.1;
  const aspBoost = state.player.aspiration === 'mogul' ? 1.15 : 1.0;
  const mood = state.player.moodMultiplier || 1.0;
  return Math.round(baseCash * hustleBoost * aspBoost * mood);
}

export function completeActiveMission(state) {
  const m = state.activeMission;
  if (!m) return null;
  const payout = calculatePayout(state, m.baseCash);
  state.player.cash += payout;
  state.player.totalEarned += payout;
  state.missionsCompleted += 1;
  state.stats.gigsFinished += 1;
  if (m.kind === 'heist') {
    state.stats.heistsPulled += 1;
    state.storyProgress.completedVault = true;
  } else {
    state.storyProgress.completedGig = true;
  }
  const skillResult = grantSkillXp(state, m.skill || 'hustle', m.xp || 30);
  state.activeMission = null;
  return { title: m.title, payout, skillResult };
}

export function checkStoryProgression(state) {
  if (state.storyIndex >= STORY_CHAPTERS.length) return null;
  const chapter = STORY_CHAPTERS[state.storyIndex];
  const p = state.storyProgress;

  let done = false;
  if (chapter.id === 'ch1_welcome' && p.usedHomeItem && p.openedPhone) done = true;
  if (chapter.id === 'ch2_wheels' && p.completedGig) done = true;
  if (chapter.id === 'ch3_heat' && p.gainedHeat && p.clearedHeat) done = true;
  if (chapter.id === 'ch4_pad' && (p.boughtFurnitureCount || 0) >= 2) done = true;
  if (chapter.id === 'ch5_vault' && p.completedVault) done = true;

  if (!done) return null;
  const cash = calculatePayout(state, chapter.rewardCash);
  state.player.cash += cash;
  state.player.totalEarned += cash;
  grantSkillXp(state, 'hustle', chapter.rewardXp);
  state.storyIndex += 1;
  return { completedChapter: chapter, cashAwarded: cash };
}
