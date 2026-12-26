// Hardware detection, adaptive performance scaling, and manual user graphics/FPS presets

export const GRAPHICS_PRESETS = [
  { id: 'auto', name: 'Auto (Adaptive)', desc: 'Matches device hardware & adjusts dynamically to keep frames smooth.' },
  { id: 'battery', name: 'Battery Saver', desc: '30 FPS cap, crisp clean shapes, maximum battery life.' },
  { id: 'balanced', name: 'Balanced 60', desc: '60 FPS target with dynamic shadows and coastal atmosphere.' },
  { id: 'ultra', name: 'Ultra Max', desc: 'Uncapped 90/120Hz frames, full neon lighting, rain, and sharp DPR.' },
  { id: 'custom', name: 'Custom', desc: 'Pick your exact graphics tier, FPS limit, and render scale.' },
];

export const QUALITY_TIERS = {
  low: {
    id: 'low',
    name: 'Low',
    shadows: false,
    extrude3d: false,
    headlightCones: false,
    rainStreaks: false,
    skidmarksMax: 45,
    particlesMax: 70,
    trafficDensity: 0.5,
    pedDensity: 0.5,
  },
  medium: {
    id: 'medium',
    name: 'Medium',
    shadows: true,
    extrude3d: true,
    headlightCones: false,
    rainStreaks: true,
    skidmarksMax: 120,
    particlesMax: 150,
    trafficDensity: 0.78,
    pedDensity: 0.78,
  },
  high: {
    id: 'high',
    name: 'High',
    shadows: true,
    extrude3d: true,
    headlightCones: true,
    rainStreaks: true,
    skidmarksMax: 220,
    particlesMax: 240,
    trafficDensity: 1.0,
    pedDensity: 1.0,
  },
  ultra: {
    id: 'ultra',
    name: 'Ultra',
    shadows: true,
    extrude3d: true,
    headlightCones: true,
    rainStreaks: true,
    skidmarksMax: 320,
    particlesMax: 320,
    trafficDensity: 1.0,
    pedDensity: 1.0,
  },
};

export const FPS_OPTIONS = [
  { id: 'auto', label: 'Auto' },
  { id: '30', label: '30 FPS' },
  { id: '45', label: '45 FPS' },
  { id: '60', label: '60 FPS' },
  { id: '120', label: '90/120+ FPS' },
];

export const SCALE_OPTIONS = [
  { id: 'auto', label: 'Auto' },
  { id: '0.75', label: '0.75x Fast' },
  { id: '1', label: '1.0x Native' },
  { id: '1.5', label: '1.5x Crisp' },
  { id: '2', label: '2.0x Retina' },
];

export function detectHardwareProfile(nativeHw = null, nav = typeof navigator !== 'undefined' ? navigator : null) {
  const cpuCores = Number(nativeHw?.cpuCores || nav?.hardwareConcurrency || 4);
  const totalRamMb = Number(
    nativeHw?.totalRamMb ||
      (nav?.deviceMemory ? Number(nav.deviceMemory) * 1024 : 4096)
  );
  const isLowRamDevice = Boolean(nativeHw?.isLowRamDevice);
  const model = nativeHw?.model || (nativeHw?.platform === 'android' ? 'Android Device' : 'Mobile / Browser');

  let tier = 'mid';
  if (isLowRamDevice || totalRamMb <= 3072 || cpuCores <= 2) {
    tier = 'low';
  } else if (totalRamMb >= 6144 && cpuCores >= 6) {
    tier = 'high';
  }

  return {
    tier,
    cpuCores,
    totalRamMb,
    isLowRamDevice,
    model,
  };
}

export function resolveEffectiveGraphics(perfSettings, hwProfile, adaptiveLevel = 0) {
  const s = perfSettings || {
    preset: 'auto',
    graphicsQuality: 'auto',
    targetFps: 'auto',
    resolutionScale: 'auto',
    showFpsHud: false,
  };

  let qualityId = 'medium';
  let targetFps = 60;
  let resolutionScale = 1.0;

  if (s.preset === 'battery') {
    qualityId = 'low';
    targetFps = 30;
    resolutionScale = 0.85;
  } else if (s.preset === 'balanced') {
    qualityId = 'medium';
    targetFps = 60;
    resolutionScale = 1.0;
  } else if (s.preset === 'ultra') {
    qualityId = 'ultra';
    targetFps = 120;
    resolutionScale = 2.0;
  } else if (s.preset === 'auto') {
    const order = ['low', 'medium', 'high', 'ultra'];
    const baseIdx = hwProfile.tier === 'low' ? 0 : hwProfile.tier === 'high' ? 2 : 1;
    const adjustedIdx = Math.max(0, Math.min(2, baseIdx + adaptiveLevel));
    qualityId = order[adjustedIdx];
    targetFps = hwProfile.tier === 'low' ? 30 : 60;
    resolutionScale =
      adjustedIdx === 0 ? 0.85 : adjustedIdx === 1 ? 1.0 : 1.5;
  }

  // Allow user per-knob overrides cleanly in custom OR over auto
  if (s.preset === 'custom' || s.graphicsQuality !== 'auto') {
    if (s.graphicsQuality && s.graphicsQuality !== 'auto' && QUALITY_TIERS[s.graphicsQuality]) {
      qualityId = s.graphicsQuality;
    }
  }
  if (s.preset === 'custom' || s.targetFps !== 'auto') {
    if (s.targetFps && s.targetFps !== 'auto') {
      const parsedFps = Number(s.targetFps);
      if (Number.isFinite(parsedFps) && parsedFps >= 24) targetFps = parsedFps;
    }
  }
  if (s.preset === 'custom' || s.resolutionScale !== 'auto') {
    if (s.resolutionScale && s.resolutionScale !== 'auto') {
      const parsedScale = Number(s.resolutionScale);
      if (Number.isFinite(parsedScale) && parsedScale >= 0.5) resolutionScale = parsedScale;
    }
  }

  const tierSpec = QUALITY_TIERS[qualityId] || QUALITY_TIERS.medium;
  return {
    ...tierSpec,
    preset: s.preset,
    targetFps,
    resolutionScale,
    showFpsHud: Boolean(s.showFpsHud),
  };
}

export class AdaptivePerformanceMonitor {
  constructor() {
    this.frameTimes = [];
    this.sampleWindowMs = 0;
    this.currentFps = 60;
    this.adaptiveLevel = 0; // 0 = hardware baseline, -1 = stepped down, -2 = minimum
    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;
  }

  recordFrame(dtSeconds, targetFps, autoEnabled) {
    const dtMs = dtSeconds * 1000;
    this.frameTimes.push(dtMs);
    this.sampleWindowMs += dtMs;
    if (this.frameTimes.length > 60) {
      const removed = this.frameTimes.shift();
      this.sampleWindowMs -= removed;
    }
    if (this.sampleWindowMs > 0) {
      this.currentFps = Math.round((this.frameTimes.length * 1000) / this.sampleWindowMs);
    }

    if (!autoEnabled || this.frameTimes.length < 25) return false;

    const minAcceptable = Math.max(24, targetFps * 0.78);
    let changed = false;
    if (this.currentFps < minAcceptable) {
      this.lowFpsStreak += dtSeconds;
      this.highFpsStreak = 0;
      if (this.lowFpsStreak >= 2.5 && this.adaptiveLevel > -2) {
        this.adaptiveLevel -= 1;
        this.lowFpsStreak = 0;
        changed = true;
      }
    } else if (this.currentFps >= targetFps - 3) {
      this.highFpsStreak += dtSeconds;
      this.lowFpsStreak = 0;
      if (this.highFpsStreak >= 8.0 && this.adaptiveLevel < 0) {
        this.adaptiveLevel += 1;
        this.highFpsStreak = 0;
        changed = true;
      }
    } else {
      this.lowFpsStreak = Math.max(0, this.lowFpsStreak - dtSeconds * 0.5);
    }
    return changed;
  }
}
