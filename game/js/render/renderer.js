import {
  BEACH_X,
  GRID_TILE,
  HAIR_STYLES,
  OCEAN_X,
  OUTFITS,
  PROPERTIES,
  ROAD_WIDTH,
  SKIN_TONES,
  VEHICLE_TYPES,
} from '../sim/constants.js';
import { getFurnitureFootprint } from '../sim/needsAndLife.js';
import { getFurnitureDef } from '../sim/state.js';

export class WorldRenderer {
  constructor(canvas, minimapCanvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mini = minimapCanvas;
    this.miniCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
    this.camX = 710;
    this.camY = 740;
    this.zoom = 1.0;
    this.dpr = 1;
    this.time = 0;
  }

  resize(resolutionScale = null) {
    const rect = this.canvas.getBoundingClientRect();
    const nativeDpr = Math.min(2, window.devicePixelRatio || 1);
    const scale = resolutionScale ? Math.min(2, Math.max(0.5, resolutionScale)) : nativeDpr;
    this.dpr = scale;
    const w = Math.max(320, Math.round(rect.width * this.dpr));
    const h = Math.max(240, Math.round(rect.height * this.dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    if (this.mini) {
      const mRect = this.mini.getBoundingClientRect();
      const mw = Math.max(88, Math.round(mRect.width * this.dpr));
      const mh = Math.max(88, Math.round(mRect.height * this.dpr));
      if (this.mini.width !== mw || this.mini.height !== mh) {
        this.mini.width = mw;
        this.mini.height = mh;
      }
    }
  }

  render(state, world, runtime, uiState, dt, gfx = null) {
    this.time += dt;
    this.gfx = gfx || {
      shadows: true,
      extrude3d: true,
      headlightCones: true,
      rainStreaks: true,
      resolutionScale: null,
    };
    this.resize(this.gfx.resolutionScale);
    const ctx = this.ctx;
    const vw = this.canvas.width / this.dpr;
    const vh = this.canvas.height / this.dpr;

    // Smooth camera tracking with speed look-ahead and indoor zoom-in
    const targetZoom = state.player.insidePropertyId ? 1.38 : state.player.vehicleId ? 0.88 : 1.05;
    this.zoom += (targetZoom - this.zoom) * Math.min(1, dt * 4.5);

    let lookAheadX = 0;
    let lookAheadY = 0;
    if (state.player.vehicleId) {
      const veh = runtime.vehicles.find((v) => v.id === state.player.vehicleId);
      if (veh) {
        lookAheadX = veh.vx * 0.24;
        lookAheadY = veh.vy * 0.24;
      }
    }
    const targetX = state.player.x + lookAheadX;
    const targetY = state.player.y + lookAheadY;
    this.camX += (targetX - this.camX) * Math.min(1, dt * 7);
    this.camY += (targetY - this.camY) * Math.min(1, dt * 7);

    const shakeX = runtime.screenShake > 0 ? (Math.random() - 0.5) * runtime.screenShake : 0;
    const shakeY = runtime.screenShake > 0 ? (Math.random() - 0.5) * runtime.screenShake : 0;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Base ocean/coastal ground fill
    ctx.fillStyle = '#3c6e47';
    ctx.fillRect(0, 0, vw, vh);

    // World Transform
    ctx.save();
    ctx.translate(vw / 2 + shakeX, vh / 2 + shakeY);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    const viewHalfW = vw / (2 * this.zoom) + 260;
    const viewHalfH = vh / (2 * this.zoom) + 260;
    const minVisX = this.camX - viewHalfW;
    const maxVisX = this.camX + viewHalfW;
    const minVisY = this.camY - viewHalfH;
    const maxVisY = this.camY + viewHalfH;

    this._drawTerrainAndRoads(ctx, world, minVisX, maxVisX, minVisY, maxVisY);
    this._drawSkidmarks(ctx, runtime);
    this._drawPads(ctx, world);
    this._drawBuildingsAndInteriors(ctx, state, world, uiState, minVisX, maxVisX, minVisY, maxVisY);
    this._drawPickups(ctx, runtime);
    this._drawVehicles(ctx, runtime, minVisX, maxVisX, minVisY, maxVisY);
    this._drawPedsAndPlayer(ctx, state, runtime);
    this._drawProjectilesAndParticles(ctx, runtime);
    this._drawFoliageAndUmbrellas(ctx, world, minVisX, maxVisX, minVisY, maxVisY);
    this._drawMissionWorldMarker(ctx, state);

    ctx.restore();

    // Day/Night atmosphere + Rain + Vignette
    this._drawAtmosphere(ctx, state, world, vw, vh);
    this._drawGpsPointer(ctx, state, vw, vh);

    ctx.restore();

    this._drawMinimap(state, world, runtime);
  }

  _drawTerrainAndRoads(ctx, world, minX, maxX, minY, maxY) {
    // Grass blocks background
    ctx.fillStyle = '#477c52';
    ctx.fillRect(0, 0, BEACH_X, world.size);

    // Concrete city block inner plazas
    ctx.fillStyle = '#9aa5b1';
    for (const rx of world.roadX) {
      ctx.fillRect(rx - ROAD_WIDTH / 2 - 22, 0, ROAD_WIDTH + 44, world.size);
    }
    for (const ry of world.roadY) {
      ctx.fillRect(0, ry - ROAD_WIDTH / 2 - 22, BEACH_X, ROAD_WIDTH + 44);
    }

    // Golden Beach Sand
    const sandGrad = ctx.createLinearGradient(BEACH_X, 0, OCEAN_X, 0);
    sandGrad.addColorStop(0, '#ead49d');
    sandGrad.addColorStop(1, '#dfc07c');
    ctx.fillStyle = sandGrad;
    ctx.fillRect(BEACH_X, 0, OCEAN_X - BEACH_X, world.size);

    // Animated Turquoise Solaria Ocean
    const oceanGrad = ctx.createLinearGradient(OCEAN_X, 0, world.size, 0);
    oceanGrad.addColorStop(0, '#2dd4bf');
    oceanGrad.addColorStop(0.35, '#0ea5e9');
    oceanGrad.addColorStop(1, '#0369a1');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(OCEAN_X, 0, world.size - OCEAN_X, world.size);

    // Shoreline wave foam
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    const startY = Math.max(0, Math.floor(minY / 40) * 40);
    const endY = Math.min(world.size, Math.ceil(maxY / 40) * 40);
    for (let y = startY; y <= endY; y += 28) {
      const waveOffset = Math.sin(y * 0.025 + this.time * 2.2) * 10;
      if (y === startY) ctx.moveTo(OCEAN_X + waveOffset, y);
      else ctx.lineTo(OCEAN_X + waveOffset, y);
    }
    ctx.stroke();

    // Sunset Wooden Pier
    const p = world.pier;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(p.x + 8, p.y + 8, p.w, p.h);
    ctx.fillStyle = '#925e34';
    ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.strokeStyle = '#714320';
    ctx.lineWidth = 2;
    for (let px = p.x + 14; px < p.x + p.w; px += 18) {
      ctx.beginPath();
      ctx.moveTo(px, p.y);
      ctx.lineTo(px, p.y + p.h);
      ctx.stroke();
    }

    // Asphalt Roads
    ctx.fillStyle = '#2b3340';
    for (const rx of world.roadX) {
      ctx.fillRect(rx - ROAD_WIDTH / 2, 0, ROAD_WIDTH, world.size);
    }
    for (const ry of world.roadY) {
      ctx.fillRect(0, ry - ROAD_WIDTH / 2, BEACH_X, ROAD_WIDTH);
    }

    // Dashed Yellow Center Lane Markings
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.setLineDash([22, 22]);
    for (const rx of world.roadX) {
      ctx.beginPath();
      ctx.moveTo(rx, Math.max(0, minY));
      ctx.lineTo(rx, Math.min(world.size, maxY));
      ctx.stroke();
    }
    for (const ry of world.roadY) {
      ctx.beginPath();
      ctx.moveTo(Math.max(0, minX), ry);
      ctx.lineTo(Math.min(BEACH_X, maxX), ry);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Crosswalks at intersections
    ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
    for (const rx of world.roadX) {
      for (const ry of world.roadY) {
        if (rx < minX - 150 || rx > maxX + 150 || ry < minY - 150 || ry > maxY + 150) continue;
        for (let s = -46; s <= 46; s += 18) {
          ctx.fillRect(rx + s - 4, ry - ROAD_WIDTH / 2 - 14, 8, 12);
          ctx.fillRect(rx + s - 4, ry + ROAD_WIDTH / 2 + 2, 8, 12);
          ctx.fillRect(rx - ROAD_WIDTH / 2 - 14, ry + s - 4, 12, 8);
          ctx.fillRect(rx + ROAD_WIDTH / 2 + 2, ry + s - 4, 12, 8);
        }
      }
    }
  }

  _drawSkidmarks(ctx, runtime) {
    for (const s of runtime.skidmarks) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = `rgba(15, 23, 42, ${s.alpha})`;
      ctx.fillRect(-5, -8, 10, 3);
      ctx.fillRect(-5, 5, 10, 3);
      ctx.restore();
    }
  }

  _drawPads(ctx, world) {
    // Garage spawn bay
    const g = world.garagePad;
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(g.x, g.y, g.w, g.h);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fillRect(g.x, g.y, g.w, g.h);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HOME GARAGE', g.x + g.w / 2, g.y + g.h - 10);
    ctx.restore();

    // BayMotors respray bay
    const r = world.resprayPad;
    ctx.save();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RESPRAY $150', r.x + r.w / 2, r.y + r.h / 2 + 4);
    ctx.restore();
  }

  _drawBuildingsAndInteriors(ctx, state, world, uiState, minX, maxX, minY, maxY) {
    for (const b of world.buildings) {
      if (b.x + b.w < minX || b.x > maxX || b.y + b.h < minY || b.y > maxY) continue;

      const isInsideThis = b.kind === 'property' && state.player.insidePropertyId === b.propertyId;
      if (isInsideThis) {
        this._drawPropertyInterior(ctx, state, b, uiState);
        continue;
      }

      // Ground drop shadow
      if (this.gfx?.shadows !== false) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.fillRect(b.x + 12, b.y + 14, b.w, b.h);
      }

      // 2.5D Extruded roof offset relative to camera
      const extrude = this.gfx?.extrude3d !== false;
      const dx = extrude ? (b.x + b.w / 2 - this.camX) * 0.045 : 0;
      const dy = extrude ? (b.y + b.h / 2 - this.camY) * 0.045 : 0;
      const depth = extrude ? (b.height || 40) * 0.48 : 0;
      const roofX = b.x + Math.max(-22, Math.min(22, dx));
      const roofY = b.y + Math.max(-22, Math.min(22, dy)) - depth * 0.35;

      // Extruded wall base
      ctx.fillStyle = b.wallColor;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.4)';
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x, b.y, b.w, b.h);

      if (extrude) {
        // Connect wall corners to roof for authentic 2.5D volume
        ctx.fillStyle = b.wallColor;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y + b.h);
        ctx.lineTo(b.x + b.w, b.y + b.h);
        ctx.lineTo(roofX + b.w, roofY + b.h);
        ctx.lineTo(roofX, roofY + b.h);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Roof plane
      ctx.fillStyle = b.roofColor;
      ctx.fillRect(roofX, roofY, b.w, b.h);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      ctx.strokeRect(roofX + 4, roofY + 4, b.w - 8, b.h - 8);

      // Rooftop mechanical details
      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.fillRect(roofX + 20, roofY + 20, 42, 28);
      ctx.fillRect(roofX + b.w - 58, roofY + 24, 34, 34);

      // Neon / Rooftop Landmark Sign
      if (b.neonSign) {
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        const labelW = Math.min(b.w - 24, b.neonSign.length * 8.6 + 24);
        const lx = roofX + b.w / 2 - labelW / 2;
        const ly = roofY + b.h / 2 - 14;
        ctx.fillRect(lx, ly, labelW, 28);
        ctx.strokeStyle = b.neonColor || '#38bdf8';
        ctx.lineWidth = 2;
        ctx.strokeRect(lx, ly, labelW, 28);
        ctx.fillStyle = b.neonColor || '#f8fafc';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.neonSign, roofX + b.w / 2, roofY + b.h / 2);
        ctx.restore();
      }

      // Doorway marker
      if (b.door) {
        ctx.fillStyle = b.neonColor || '#fbbf24';
        ctx.fillRect(b.door.x - 18, b.y + b.h - 5, 36, 9);
      }
    }
  }

  _drawPropertyInterior(ctx, state, b, uiState) {
    const inner = b.interior;
    const propState = state.home.properties[b.propertyId];
    const floorColors = {
      oak: ['#9c7148', '#8e643d'],
      marble: ['#ede8df', '#ded7cb'],
      checker: ['#f5f0e6', '#334155'],
      slate: ['#2e3a4b', '#252f3d'],
    }[propState?.floorStyle || 'oak'];

    // Outer walls
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(b.x, b.y, b.w, b.h);

    // Tiled floor
    for (let gy = 0; gy < inner.rows; gy++) {
      for (let gx = 0; gx < inner.cols; gx++) {
        ctx.fillStyle = (gx + gy) % 2 === 0 ? floorColors[0] : floorColors[1];
        ctx.fillRect(
          inner.originX + gx * GRID_TILE,
          inner.originY + gy * GRID_TILE,
          GRID_TILE,
          GRID_TILE
        );
      }
    }

    // Build mode grid overlay
    if (uiState.buildMode) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= inner.cols; gx++) {
        ctx.beginPath();
        ctx.moveTo(inner.originX + gx * GRID_TILE, inner.originY);
        ctx.lineTo(inner.originX + gx * GRID_TILE, inner.originY + inner.h);
        ctx.stroke();
      }
      for (let gy = 0; gy <= inner.rows; gy++) {
        ctx.beginPath();
        ctx.moveTo(inner.originX, inner.originY + gy * GRID_TILE);
        ctx.lineTo(inner.originX + inner.w, inner.originY + gy * GRID_TILE);
        ctx.stroke();
      }
    }

    // Welcome doorway mat
    const doorPx = inner.originX + inner.doorTileX * GRID_TILE;
    const doorPy = inner.originY + inner.doorTileY * GRID_TILE;
    ctx.fillStyle = '#f97316';
    ctx.fillRect(doorPx + 4, doorPy + GRID_TILE - 8, GRID_TILE - 8, 16);

    // Draw Rugs first, then solid Furniture
    const furniture = propState?.furniture || [];
    const sorted = [...furniture].sort((a, z) => {
      const da = getFurnitureDef(a.defId);
      const dz = getFurnitureDef(z.defId);
      return (dz?.walkable ? 1 : 0) - (da?.walkable ? 1 : 0);
    });

    for (const item of sorted) {
      const def = getFurnitureDef(item.defId);
      if (!def) continue;
      const fp = getFurnitureFootprint(def, item.rot);
      const px = inner.originX + item.gx * GRID_TILE;
      const py = inner.originY + item.gy * GRID_TILE;
      const pw = fp.w * GRID_TILE;
      const ph = fp.h * GRID_TILE;

      this._drawFurniturePiece(ctx, def, px, py, pw, ph, item.uid === uiState.selectedFurnitureUid);
    }

    // Build mode placement preview ghost
    if (uiState.buildMode && uiState.placingDefId && uiState.ghostTile) {
      const def = getFurnitureDef(uiState.placingDefId);
      if (def) {
        const fp = getFurnitureFootprint(def, uiState.placingRot || 0);
        const px = inner.originX + uiState.ghostTile.gx * GRID_TILE;
        const py = inner.originY + uiState.ghostTile.gy * GRID_TILE;
        ctx.fillStyle = uiState.ghostValid ? 'rgba(16, 185, 129, 0.45)' : 'rgba(244, 63, 94, 0.45)';
        ctx.fillRect(px + 2, py + 2, fp.w * GRID_TILE - 4, fp.h * GRID_TILE - 4);
        ctx.strokeStyle = uiState.ghostValid ? '#34d399' : '#fb7185';
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 2, py + 2, fp.w * GRID_TILE - 4, fp.h * GRID_TILE - 4);
      }
    }
  }

  _drawFurniturePiece(ctx, def, px, py, pw, ph, selected) {
    ctx.save();
    if (!def.walkable) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(px + 5, py + 6, pw - 6, ph - 6);
    }
    ctx.fillStyle = def.color;
    ctx.fillRect(px + 3, py + 3, pw - 6, ph - 6);
    ctx.fillStyle = def.accent;
    if (def.id === 'king_bed' || def.id === 'futon') {
      // Pillows
      ctx.fillRect(px + 7, py + 7, pw / 2 - 10, 12);
      if (pw > 50) ctx.fillRect(px + pw / 2 + 3, py + 7, pw / 2 - 10, 12);
    } else if (def.id === 'shower') {
      ctx.beginPath();
      ctx.arc(px + pw / 2, py + ph / 2, 7, 0, Math.PI * 2);
      ctx.fill();
    } else if (def.id === 'palm_plant') {
      ctx.fillStyle = '#15803d';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(px + pw / 2 + Math.cos(a) * 6, py + ph / 2 + Math.sin(a) * 6, 8, 4, a, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (def.id === 'hacker_desk' || def.id === 'oled_tv' || def.id === 'arcade_cab') {
      ctx.fillRect(px + 8, py + 8, pw - 16, Math.max(8, ph * 0.3));
    } else {
      ctx.fillRect(px + 8, py + 8, pw - 16, 6);
    }

    if (selected) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
    }
    ctx.restore();
  }

  _drawPickups(ctx, runtime) {
    for (const p of runtime.pickups) {
      const bob = Math.sin(this.time * 5 + p.x) * 3;
      ctx.save();
      ctx.translate(p.x, p.y + bob);
      ctx.fillStyle = '#10b981';
      ctx.fillRect(-10, -7, 20, 14);
      ctx.strokeStyle = '#ecfdf5';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-10, -7, 20, 14);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('$', 0, 0);
      ctx.restore();
    }
  }

  _drawVehicles(ctx, runtime, minX, maxX, minY, maxY) {
    for (const v of runtime.vehicles) {
      if (v.x < minX || v.x > maxX || v.y < minY || v.y > maxY) continue;
      const def = VEHICLE_TYPES[v.typeId] || VEHICLE_TYPES.sedan;
      ctx.save();
      ctx.translate(v.x, v.y);
      ctx.rotate(v.angle);

      // Headlights cone at night
      if (v.headlightsOn && this.gfx?.headlightCones !== false) {
        const cone = ctx.createLinearGradient(def.w / 2, 0, def.w / 2 + 125, 0);
        cone.addColorStop(0, 'rgba(254, 240, 138, 0.36)');
        cone.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(def.w / 2, -def.h * 0.35);
        ctx.lineTo(def.w / 2 + 125, -def.h * 1.45);
        ctx.lineTo(def.w / 2 + 125, def.h * 1.45);
        ctx.lineTo(def.w / 2, def.h * 0.35);
        ctx.closePath();
        ctx.fill();
      }

      // Drop shadow
      if (this.gfx?.shadows !== false) {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(-def.w / 2 + 3, -def.h / 2 + 4, def.w, def.h);
      }

      // Wheels
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(def.w * 0.2, -def.h / 2 - 2, 10, 4);
      ctx.fillRect(def.w * 0.2, def.h / 2 - 2, 10, 4);
      ctx.fillRect(-def.w * 0.35, -def.h / 2 - 2, 10, 4);
      ctx.fillRect(-def.w * 0.35, def.h / 2 - 2, 10, 4);

      // Main chassis
      ctx.fillStyle = v.color;
      this._roundRect(ctx, -def.w / 2, -def.h / 2, def.w, def.h, 5);
      ctx.fill();

      // Police door stripe
      if (v.isPolice) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(-def.w * 0.18, -def.h / 2, def.w * 0.36, def.h);
      }

      // Cabin windshield & rear glass
      ctx.fillStyle = '#1e293b';
      this._roundRect(ctx, -def.w * 0.16, -def.h * 0.36, def.w * 0.44, def.h * 0.72, 3);
      ctx.fill();
      ctx.fillStyle = v.color;
      ctx.fillRect(-def.w * 0.12, -def.h * 0.3, def.w * 0.22, def.h * 0.6);

      // Brake lights & headlights
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(def.w / 2 - 3, -def.h * 0.38, 3, 5);
      ctx.fillRect(def.w / 2 - 3, def.h * 0.38 - 5, 3, 5);
      ctx.fillStyle = v.drifting ? '#ff1e56' : '#ef4444';
      ctx.fillRect(-def.w / 2, -def.h * 0.38, 3, 5);
      ctx.fillRect(-def.w / 2, def.h * 0.38 - 5, 3, 5);

      // Police flashing lightbar
      if (v.isPolice && v.sirenOn) {
        const flashRed = Math.floor(this.time * 10) % 2 === 0;
        ctx.fillStyle = flashRed ? '#ef4444' : '#3b82f6';
        ctx.fillRect(-3, -def.h * 0.35, 6, def.h * 0.35);
        ctx.fillStyle = flashRed ? '#3b82f6' : '#ef4444';
        ctx.fillRect(-3, 0, 6, def.h * 0.35);
      }

      ctx.restore();
    }
  }

  _drawPedsAndPlayer(ctx, state, runtime) {
    // NPCs & pedestrians
    for (const ped of runtime.peds) {
      if (ped.hp <= 0) continue;
      this._drawCharacter(ctx, ped.x, ped.y, ped.angle, ped.walkPhase, {
        skin: ped.skin,
        hair: ped.hair,
        top: ped.top,
        pants: ped.pants,
      });
      if (ped.namedId) {
        ctx.save();
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        const w = ctx.measureText(ped.name).width + 12;
        ctx.fillRect(ped.x - w / 2, ped.y - 31, w, 15);
        ctx.fillStyle = '#fde68a';
        ctx.fillText(ped.name, ped.x, ped.y - 20);
        ctx.restore();
      }
    }

    // Player (if on foot)
    if (!state.player.vehicleId) {
      const p = state.player;
      const skin = (SKIN_TONES.find((s) => s.id === p.skin) || SKIN_TONES[1]).hex;
      const hair = (HAIR_STYLES.find((h) => h.id === p.hair) || HAIR_STYLES[0]).color;
      const outfit = OUTFITS.find((o) => o.id === p.outfit) || OUTFITS[0];

      this._drawCharacter(ctx, p.x, p.y, p.angle, p.walkPhase, {
        skin,
        hair,
        top: outfit.top,
        pants: outfit.pants,
        weaponId: p.weaponId,
      });

      // Original Sims-inspired Faceted Hex-Prism Status Gem above player!
      this._drawStatusGem(ctx, p);

      // Action progress ring & icon bubble
      if (p.actionState) {
        const pct = Math.max(0, Math.min(1, 1 - p.actionState.timer / p.actionState.total));
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(p.x, p.y - 38, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#34d399';
        ctx.beginPath();
        ctx.arc(p.x, p.y - 38, 13, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
        ctx.stroke();
        ctx.font = '12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.actionState.icon || '★', p.x, p.y - 38);
        ctx.restore();
      }
    }
  }

  _drawCharacter(ctx, x, y, angle, walkPhase, look) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    const swing = Math.sin(walkPhase) * 4;
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 11, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Arms
    ctx.fillStyle = look.skin;
    ctx.fillRect(-3 + swing, -12, 7, 5);
    ctx.fillRect(-3 - swing, 7, 7, 5);

    // Held weapon
    if (look.weaponId === 'bat') {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(4, 7, 14, 3);
    } else if (look.weaponId === 'pulse') {
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(4, 6, 11, 4);
    }

    // Torso
    ctx.fillStyle = look.top;
    this._roundRect(ctx, -7, -9, 14, 18, 5);
    ctx.fill();

    // Head
    ctx.fillStyle = look.skin;
    ctx.beginPath();
    ctx.arc(1, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();

    // Hair cap
    ctx.fillStyle = look.hair;
    ctx.beginPath();
    ctx.arc(-1, 0, 6.5, Math.PI * 0.55, Math.PI * 1.45);
    ctx.fill();

    ctx.restore();
  }

  _drawStatusGem(ctx, player) {
    const n = player.needs;
    const minNeed = Math.min(n.energy, n.hunger, n.hygiene, n.fun, n.social, n.comfort);
    const gemColor = minNeed < 22 ? '#fb7185' : player.moodMultiplier >= 1.2 ? '#34d399' : '#facc15';
    const bob = Math.sin(this.time * 3.4) * 2.5;
    const gy = player.y - 25 + bob;

    ctx.save();
    ctx.translate(player.x, gy);
    ctx.fillStyle = gemColor;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, -2);
    ctx.lineTo(4, 6);
    ctx.lineTo(-4, 6);
    ctx.lineTo(-6, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawProjectilesAndParticles(ctx, runtime) {
    for (const pr of runtime.projectiles) {
      ctx.save();
      ctx.fillStyle = pr.color;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (const pt of runtime.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawFoliageAndUmbrellas(ctx, world, minX, maxX, minY, maxY) {
    for (const u of world.umbrellas) {
      if (u.x < minX || u.x > maxX || u.y < minY || u.y > maxY) continue;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.arc(u.x + 6, u.y + 6, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = u.color;
      ctx.beginPath();
      ctx.arc(u.x, u.y, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(u.x, u.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const palm of world.palms) {
      if (palm.x < minX || palm.x > maxX || palm.y < minY || palm.y > maxY) continue;
      const sway = Math.sin(this.time * 1.6 + palm.seed) * 2.5;
      ctx.save();
      ctx.translate(palm.x + sway, palm.y);
      ctx.scale(palm.scale, palm.scale);
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath();
      ctx.arc(8, 10, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#15803d';
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + sway * 0.02;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * 14, Math.sin(a) * 14, 15, 5, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawMissionWorldMarker(ctx, state) {
    const m = state.activeMission;
    if (!m) return;
    const tx = m.phase === 'escape' ? m.escapeX : m.targetX;
    const ty = m.phase === 'escape' ? m.escapeY : m.targetY;
    const pulse = 22 + Math.sin(this.time * 5.5) * 6;
    ctx.save();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(tx, ty, pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(250, 204, 21, 0.2)';
    ctx.fill();
    ctx.restore();
  }

  _drawAtmosphere(ctx, state, world, vw, vh) {
    const h = state.timeOfDay;
    let tint = null;
    if (h >= 19.5 || h < 5.5) {
      tint = 'rgba(9, 17, 42, 0.44)';
    } else if (h >= 17.5 && h < 19.5) {
      const p = (h - 17.5) / 2;
      tint = `rgba(249, 115, 22, ${0.14 * (1 - p) + 0.04})`;
    } else if (h >= 5.5 && h < 7.2) {
      tint = 'rgba(251, 191, 36, 0.09)';
    }

    if (tint && !state.player.insidePropertyId) {
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, vw, vh);
    }

    // Tropical Rain Streaks
    if (state.weather === 'rain' && !state.player.insidePropertyId && this.gfx?.rainStreaks !== false) {
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 42; i++) {
        const rx = ((i * 193 + this.time * 420) % vw);
        const ry = ((i * 137 + this.time * 680) % vh);
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 8, ry + 18);
      }
      ctx.stroke();
    }
  }

  _drawGpsPointer(ctx, state, vw, vh) {
    const m = state.activeMission;
    if (!m) return;
    const tx = m.phase === 'escape' ? m.escapeX : m.targetX;
    const ty = m.phase === 'escape' ? m.escapeY : m.targetY;
    const dx = tx - state.player.x;
    const dy = ty - state.player.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 160) return;

    const angle = Math.atan2(dy, dx);
    const radius = Math.min(vw, vh) * 0.28;
    const px = vw / 2 + Math.cos(angle) * radius;
    const py = vh / 2 + Math.sin(angle) * radius;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, -8);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawMinimap(state, world, runtime) {
    if (!this.miniCtx || !this.mini) return;
    const mctx = this.miniCtx;
    const mw = this.mini.width / this.dpr;
    const mh = this.mini.height / this.dpr;
    const scale = mw / world.size;

    mctx.save();
    mctx.scale(this.dpr, this.dpr);
    mctx.fillStyle = '#1e293b';
    mctx.fillRect(0, 0, mw, mh);

    // Ocean
    mctx.fillStyle = '#0284c7';
    mctx.fillRect(OCEAN_X * scale, 0, (world.size - OCEAN_X) * scale, mh);

    // Roads
    mctx.fillStyle = '#475569';
    for (const rx of world.roadX) {
      mctx.fillRect((rx - ROAD_WIDTH / 2) * scale, 0, Math.max(2, ROAD_WIDTH * scale), mh);
    }
    for (const ry of world.roadY) {
      mctx.fillRect(0, (ry - ROAD_WIDTH / 2) * scale, BEACH_X * scale, Math.max(2, ROAD_WIDTH * scale));
    }

    // Buildings
    for (const b of world.buildings) {
      mctx.fillStyle = b.kind === 'property' ? '#34d399' : b.kind === 'respray' ? '#f59e0b' : '#94a3b8';
      mctx.fillRect(b.x * scale, b.y * scale, Math.max(2, b.w * scale), Math.max(2, b.h * scale));
    }

    // Police blips
    for (const v of runtime.vehicles) {
      if (v.isPolice && v.aiMode === 'police_chase') {
        mctx.fillStyle = Math.floor(this.time * 8) % 2 === 0 ? '#ef4444' : '#3b82f6';
        mctx.beginPath();
        mctx.arc(v.x * scale, v.y * scale, 2.8, 0, Math.PI * 2);
        mctx.fill();
      }
    }

    // Active Mission Blip
    if (state.activeMission) {
      const m = state.activeMission;
      const mx = m.phase === 'escape' ? m.escapeX : m.targetX;
      const my = m.phase === 'escape' ? m.escapeY : m.targetY;
      mctx.fillStyle = '#facc15';
      mctx.beginPath();
      mctx.arc(mx * scale, my * scale, 4.2, 0, Math.PI * 2);
      mctx.fill();
    }

    // Player Marker
    mctx.fillStyle = '#ffffff';
    mctx.strokeStyle = '#0f172a';
    mctx.lineWidth = 1.5;
    mctx.beginPath();
    mctx.arc(state.player.x * scale, state.player.y * scale, 3.8, 0, Math.PI * 2);
    mctx.fill();
    mctx.stroke();

    mctx.restore();
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
