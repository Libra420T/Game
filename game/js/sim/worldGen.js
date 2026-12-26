import {
  WORLD_SIZE,
  BEACH_X,
  OCEAN_X,
  GRID_TILE,
  ROAD_X,
  ROAD_Y,
  ROAD_WIDTH,
  PROPERTIES,
} from './constants.js';

export function buildWorld() {
  const buildings = [
    // --- Player Ownable Properties (Interior tile aligned + 12px outer walls) ---
    createPropertyBuilding('prop_studio', 'studio', 540, 540, '#f4a261', '#e9c46a', '#fb7185', 'PALMS STUDIO', 34),
    createPropertyBuilding('prop_loft', 'loft', 1730, 2340, '#64748b', '#475569', '#38bdf8', 'SUNSET LOFT', 46),
    createPropertyBuilding('prop_penthouse', 'penthouse', 2318, 540, '#f8fafc', '#cbd5e1', '#14b8a6', 'OCEAN PENTHOUSE', 68),

    // --- Key Interactive Landmarks ---
    {
      id: 'baymotors',
      name: 'BayMotors Auto & Respray',
      district: 'BayMotors',
      kind: 'respray',
      x: 530,
      y: 2330,
      w: 360,
      h: 220,
      height: 36,
      wallColor: '#334155',
      roofColor: '#1e293b',
      neonColor: '#f59e0b',
      neonSign: 'BAYMOTORS RESPRAY',
      door: { x: 710, y: 2566, label: 'Respray & Repair ($150)' },
    },
    {
      id: 'arcade_vault',
      name: 'Solaria Arcade & Vault',
      district: 'Neon Downtown',
      kind: 'heist',
      x: 1140,
      y: 1130,
      w: 340,
      h: 260,
      height: 58,
      wallColor: '#1e293b',
      roofColor: '#0f172a',
      neonColor: '#22d3ee',
      neonSign: 'SOLARIA ARCADE',
      door: { x: 1310, y: 1406, label: 'Arcade Vault Terminal' },
    },
    {
      id: 'diner_247',
      name: "Rico's 24/7 Sunset Diner",
      district: 'Neon Downtown',
      kind: 'diner',
      x: 1740,
      y: 1140,
      w: 340,
      h: 220,
      height: 32,
      wallColor: '#fef3c7',
      roofColor: '#ef4444',
      neonColor: '#fb7185',
      neonSign: '24/7 DINER',
      door: { x: 1910, y: 1376, label: "Order Tacos ($28)" },
    },
    {
      id: 'turbobean',
      name: 'TurboBean Espresso & Bodega',
      district: 'Neon Downtown',
      kind: 'bodega',
      x: 1740,
      y: 540,
      w: 340,
      h: 240,
      height: 44,
      wallColor: '#78350f',
      roofColor: '#451a03',
      neonColor: '#fbbf24',
      neonSign: 'TURBOBEAN 24H',
      door: { x: 1910, y: 796, label: 'Espresso & Supplies ($22)' },
    },
    {
      id: 'club_helios',
      name: 'Club Helios Oceanfront',
      district: 'Oceanfront Strip',
      kind: 'club',
      x: 2330,
      y: 1140,
      w: 330,
      h: 280,
      height: 52,
      wallColor: '#134e4a',
      roofColor: '#0f172a',
      neonColor: '#34d399',
      neonSign: 'CLUB HELIOS',
      door: { x: 2495, y: 1436, label: 'Hit Dance Floor' },
    },
    {
      id: 'precinct',
      name: 'Solaria Bay Precinct',
      district: 'Precinct Plaza',
      kind: 'precinct',
      x: 1140,
      y: 1730,
      w: 340,
      h: 250,
      height: 50,
      wallColor: '#1e3a8a',
      roofColor: '#172554',
      neonColor: '#60a5fa',
      neonSign: 'SBPD PRECINCT',
      door: { x: 1310, y: 1996, label: 'Precinct Desk' },
    },
    {
      id: 'hospital',
      name: 'Palm Coast Medical',
      district: 'Neon Downtown',
      kind: 'hospital',
      x: 530,
      y: 1730,
      w: 340,
      h: 250,
      height: 56,
      wallColor: '#e2e8f0',
      roofColor: '#cbd5e1',
      neonColor: '#f43f5e',
      neonSign: 'COAST MED +',
      door: { x: 700, y: 1996, label: 'Quick Medkit ($45)' },
    },

    // --- Architectural City Towers, Shops & Dock Warehouses ---
    {
      id: 'solacola_tower',
      name: 'SolaCola Plaza',
      district: 'Neon Downtown',
      kind: 'decor',
      x: 1140,
      y: 540,
      w: 350,
      h: 320,
      height: 82,
      wallColor: '#0284c7',
      roofColor: '#0c4a6e',
      neonColor: '#38bdf8',
      neonSign: 'SOLACOLA TOWER',
    },
    {
      id: 'palms_mall',
      name: 'Palms Galleria',
      district: 'Palms Heights',
      kind: 'decor',
      x: 530,
      y: 1140,
      w: 340,
      h: 290,
      height: 48,
      wallColor: '#fcd34d',
      roofColor: '#d97706',
      neonColor: '#fb7185',
      neonSign: 'PALMS GALLERIA',
    },
    {
      id: 'downtown_exchange',
      name: 'Solaria Exchange',
      district: 'Neon Downtown',
      kind: 'decor',
      x: 1740,
      y: 1730,
      w: 340,
      h: 320,
      height: 76,
      wallColor: '#475569',
      roofColor: '#1e293b',
      neonColor: '#fbbf24',
      neonSign: 'SOLARIA EXCHANGE',
    },
    {
      id: 'beach_suites',
      name: 'Coral Boardwalk Suites',
      district: 'Oceanfront Strip',
      kind: 'decor',
      x: 2330,
      y: 1730,
      w: 320,
      h: 300,
      height: 60,
      wallColor: '#fda4af',
      roofColor: '#be123c',
      neonColor: '#fef08a',
      neonSign: 'CORAL SUITES',
    },
    {
      id: 'dock_warehouse',
      name: 'Sunset Cargo Depot',
      district: 'Sunset Docks',
      kind: 'decor',
      x: 1140,
      y: 2340,
      w: 350,
      h: 230,
      height: 36,
      wallColor: '#b45309',
      roofColor: '#78350f',
      neonColor: '#fb923c',
      neonSign: 'SUNSET CARGO',
    },
    {
      id: 'marina_office',
      name: 'Marina Harbor Club',
      district: 'Sunset Docks',
      kind: 'decor',
      x: 2330,
      y: 2340,
      w: 310,
      h: 220,
      height: 40,
      wallColor: '#0f766e',
      roofColor: '#115e59',
      neonColor: '#5eead4',
      neonSign: 'HARBOR MARINA',
    },
  ];

  // Palms lining avenues, parks, and sandy beach
  const palms = [];
  for (let y = 260; y <= 2900; y += 220) {
    palms.push({ x: BEACH_X - 24, y, scale: 1.05, seed: y * 0.13 });
    if (y % 440 !== 0) {
      palms.push({ x: 260, y, scale: 0.95, seed: y * 0.27 });
    }
  }
  for (let x = 300; x <= 2500; x += 300) {
    palms.push({ x, y: 260, scale: 1.0, seed: x * 0.19 });
    palms.push({ x, y: 3000, scale: 0.95, seed: x * 0.31 });
  }
  // Beach umbrellas
  const umbrellas = [
    { x: 2810, y: 680, color: '#fb7185' },
    { x: 2840, y: 840, color: '#38bdf8' },
    { x: 2820, y: 1260, color: '#facc15' },
    { x: 2845, y: 1580, color: '#34d399' },
    { x: 2815, y: 1940, color: '#f97316' },
    { x: 2835, y: 2540, color: '#fb7185' },
  ];

  // Streetlights at intersections & avenues
  const streetlights = [];
  for (const rx of ROAD_X) {
    for (const ry of ROAD_Y) {
      streetlights.push({ x: rx - 82, y: ry - 82 });
      streetlights.push({ x: rx + 82, y: ry + 82 });
    }
  }

  // Pier wooden deck extending into ocean at Sunset Docks (y = 2220)
  const pier = { x: BEACH_X, y: 2150, w: 390, h: 140 };

  // Home Garage pickup zone right south of Palms Studio
  const garagePad = { x: 540, y: 870, w: 140, h: 75, spawnX: 610, spawnY: 908 };

  // Auto Shop respray bay zone right south of BayMotors
  const resprayPad = { x: 640, y: 2566, w: 150, h: 76 };

  return {
    size: WORLD_SIZE,
    beachX: BEACH_X,
    oceanX: OCEAN_X,
    roadX: ROAD_X,
    roadY: ROAD_Y,
    roadWidth: ROAD_WIDTH,
    buildings,
    palms,
    umbrellas,
    streetlights,
    pier,
    garagePad,
    resprayPad,
    landmarks: buildLandmarksMap(buildings),
  };
}

function createPropertyBuilding(id, propertyId, x, y, wallColor, roofColor, neonColor, neonSign, height) {
  const def = PROPERTIES[propertyId];
  const wallPad = 12;
  const w = def.cols * GRID_TILE + wallPad * 2;
  const h = def.rows * GRID_TILE + wallPad * 2;
  return {
    id,
    name: def.name,
    district: def.district,
    kind: 'property',
    propertyId,
    x,
    y,
    w,
    h,
    height,
    wallColor,
    roofColor,
    neonColor,
    neonSign,
    interior: {
      originX: x + wallPad,
      originY: y + wallPad,
      cols: def.cols,
      rows: def.rows,
      w: def.cols * GRID_TILE,
      h: def.rows * GRID_TILE,
      doorTileX: Math.floor(def.cols / 2),
      doorTileY: def.rows - 1,
    },
    door: {
      x: x + w / 2,
      y: y + h + 8,
      label: `Enter ${def.name}`,
    },
  };
}

function buildLandmarksMap(buildings) {
  const map = {};
  for (const b of buildings) {
    map[b.id] = b;
  }
  return map;
}

export function getDistrictAt(x, y) {
  if (x >= BEACH_X) return 'Solaria Beach';
  if (y > 2050 && x > 1050) return 'Sunset Docks';
  if (y > 2050 && x <= 1050) return 'BayMotors';
  if (x > 2050) return 'Oceanfront Strip';
  if (x >= 1000 && x <= 2050 && y >= 500 && y <= 2050) return 'Neon Downtown';
  return 'Palms Heights';
}

export function getPropertyBuilding(world, propertyId) {
  const def = PROPERTIES[propertyId];
  if (!def) return null;
  return world.landmarks[def.buildingId] || null;
}

export function isPointInsideBuilding(world, x, y, radius = 10, activeInteriorPropId = null) {
  for (const b of world.buildings) {
    if (b.kind === 'property' && activeInteriorPropId === b.propertyId) {
      // When inside this property, collide only with outer walls except open doorway
      const inner = b.interior;
      const doorMinX = inner.originX + (inner.doorTileX - 0.35) * GRID_TILE;
      const doorMaxX = inner.originX + (inner.doorTileX + 1.35) * GRID_TILE;
      const exitingSouth = y > inner.originY + inner.h - radius && x >= doorMinX && x <= doorMaxX;
      if (exitingSouth) continue;
      if (
        x - radius < inner.originX ||
        x + radius > inner.originX + inner.w ||
        y - radius < inner.originY ||
        y + radius > inner.originY + inner.h
      ) {
        return b;
      }
      continue;
    }

    if (
      x + radius > b.x &&
      x - radius < b.x + b.w &&
      y + radius > b.y &&
      y - radius < b.y + b.h
    ) {
      return b;
    }
  }
  return null;
}
