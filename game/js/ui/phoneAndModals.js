import {
  ASPIRATIONS,
  FLOOR_STYLES,
  FURNITURE_CATALOG,
  HAIR_STYLES,
  NPC_ROSTER,
  OUTFITS,
  PROPERTIES,
  RADIO_STATIONS,
  SKIN_TONES,
  STORY_CHAPTERS,
  VEHICLE_TYPES,
} from '../sim/constants.js';
import {
  buyProperty,
  getRelationshipTier,
  interactWithNpc,
  setPropertyFloorStyle,
} from '../sim/needsAndLife.js';
import { GIG_TEMPLATES, cancelActiveMission, startGig } from '../sim/missions.js';
import { deserializeSave, serializeSave } from '../sim/state.js';
import {
  FPS_OPTIONS,
  GRAPHICS_PRESETS,
  QUALITY_TIERS,
  SCALE_OPTIONS,
} from '../sim/graphicsProfile.js';
import { AppBridge } from './bridge.js';

export function setupDialogHelpers(dialog) {
  if (!dialog) return;
  dialog.addEventListener('close', () => {
    dialog.returnValue = '';
  });
  // Light-dismiss fallback for browsers without closedby="any"
  if (!('closedBy' in HTMLDialogElement.prototype) && dialog.getAttribute('closedby') === 'any') {
    let outsideDown = false;
    const isOut = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    dialog.addEventListener('pointerdown', (e) => {
      outsideDown = isOut(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (outsideDown && isOut(e)) dialog.close();
    });
  }
}

export class ModalManager {
  constructor(ctx) {
    this.ctx = ctx; // { getState, setState, world, runtime, audio, uiState, toast, saveNow, spawnGarageCar }
    this.creatorDialog = document.getElementById('creator-dialog');
    this.phoneDialog = document.getElementById('phone-dialog');
    this.npcDialog = document.getElementById('npc-dialog');
    this.buildDialog = document.getElementById('build-dialog');
    this.minigameDialog = document.getElementById('minigame-dialog');

    [
      this.creatorDialog,
      this.phoneDialog,
      this.npcDialog,
      this.buildDialog,
      this.minigameDialog,
    ].forEach(setupDialogHelpers);

    this.phoneTab = 'hustles';
    this.buildCategory = 'sleep';
    this.lastOtaManifest = null;
    this.minigameTimer = null;

    this._initCreator();
    this._initPhone();
    this._initBuildModal();
  }

  openCreator() {
    this.creatorDialog.showModal();
  }

  _initCreator() {
    const form = document.getElementById('creator-form');
    const nameInput = document.getElementById('char-name');
    const skinWrap = document.getElementById('skin-swatches');
    const hairWrap = document.getElementById('hair-swatches');
    const outfitWrap = document.getElementById('outfit-swatches');
    const aspWrap = document.getElementById('aspiration-list');

    let picked = {
      skin: 'golden_tan',
      hair: 'fade',
      outfit: 'resort',
      aspiration: 'mogul',
    };

    const renderSwatches = () => {
      skinWrap.innerHTML = SKIN_TONES.map(
        (s) =>
          `<button type="button" class="swatch-btn ${picked.skin === s.id ? 'selected' : ''}" data-skin="${s.id}" aria-label="${s.name}" style="background:${s.hex}"></button>`
      ).join('');
      hairWrap.innerHTML = HAIR_STYLES.map(
        (h) =>
          `<button type="button" class="chip-btn ${picked.hair === h.id ? 'selected' : ''}" data-hair="${h.id}">${h.name}</button>`
      ).join('');
      outfitWrap.innerHTML = OUTFITS.map(
        (o) =>
          `<button type="button" class="chip-btn ${picked.outfit === o.id ? 'selected' : ''}" data-outfit="${o.id}"><span class="dot" style="background:${o.top}"></span>${o.name}</button>`
      ).join('');
      aspWrap.innerHTML = ASPIRATIONS.map(
        (a) => `
          <button type="button" class="asp-card ${picked.aspiration === a.id ? 'selected' : ''}" data-asp="${a.id}">
            <strong>${a.name}</strong>
            <span class="badge">${a.bonusLabel}</span>
            <small>${a.description}</small>
          </button>`
      ).join('');
    };
    renderSwatches();

    this.creatorDialog.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.skin) picked.skin = btn.dataset.skin;
      if (btn.dataset.hair) picked.hair = btn.dataset.hair;
      if (btn.dataset.outfit) picked.outfit = btn.dataset.outfit;
      if (btn.dataset.asp) picked.aspiration = btn.dataset.asp;
      if (btn.dataset.skin || btn.dataset.hair || btn.dataset.outfit || btn.dataset.asp) {
        this.ctx.audio.unlock();
        this.ctx.audio.playSfx('tap');
        renderSwatches();
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.ctx.audio.unlock();
      this.ctx.audio.playSfx('success');
      this.ctx.startNewGame({
        name: nameInput.value.trim() || 'Alex Vega',
        ...picked,
      });
      this.creatorDialog.close();
    });
  }

  _initPhone() {
    document.getElementById('phone-nav').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-phone-tab]');
      if (!btn) return;
      this.phoneTab = btn.dataset.phoneTab;
      this.ctx.audio.playSfx('tap');
      this.renderPhoneContent();
    });

    document.getElementById('phone-close').addEventListener('click', () => {
      this.phoneDialog.close();
    });
  }

  openPhone(tab = null) {
    if (tab) this.phoneTab = tab;
    const state = this.ctx.getState();
    state.storyProgress.openedPhone = true;
    this.renderPhoneContent();
    this.phoneDialog.showModal();
  }

  renderPhoneContent() {
    const state = this.ctx.getState();
    const body = document.getElementById('phone-body');
    document.querySelectorAll('#phone-nav [data-phone-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.phoneTab === this.phoneTab);
    });

    if (this.phoneTab === 'hustles') {
      const chapter = STORY_CHAPTERS[state.storyIndex];
      const storyHtml = chapter
        ? `<section class="phone-card highlight">
             <div class="row-between"><span class="tag">Story Chapter ${state.storyIndex + 1}/${STORY_CHAPTERS.length}</span><strong>+$${chapter.rewardCash}</strong></div>
             <h3>${chapter.title}</h3>
             <p>${chapter.desc}</p>
           </section>`
        : `<section class="phone-card highlight"><h3>All Story Chapters Complete!</h3><p>You rule Solaria Bay. Keep pulling Vault Heists & building penthouses!</p></section>`;

      const activeHtml = state.activeMission
        ? `<section class="phone-card warn">
             <div class="row-between"><strong>Active: ${state.activeMission.title}</strong><span>${Math.ceil(state.activeMission.timeLeft)}s left</span></div>
             <p>${state.activeMission.description}</p>
             <button type="button" class="btn-secondary" data-cancel-gig="1">Cancel Active Gig</button>
           </section>`
        : '';

      const gigsHtml = GIG_TEMPLATES.map(
        (g) => `
          <article class="phone-card">
            <div class="row-between">
              <strong>${g.title}</strong>
              <span class="cash-pill">~$${g.baseCash}</span>
            </div>
            <p>${g.description}</p>
            <div class="row-between">
              <small>${g.timeLimit}s limit · ${g.heatAdded > 0 ? 'Adds Heat' : 'Clean Job'}</small>
              <button type="button" class="btn-primary" data-start-gig="${g.id}" ${state.activeMission ? 'disabled' : ''}>Accept</button>
            </div>
          </article>`
      ).join('');

      body.innerHTML = `${storyHtml}${activeHtml}<div class="stack">${gigsHtml}</div>`;
      body.querySelectorAll('[data-start-gig]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = startGig(state, this.ctx.world, btn.dataset.startGig);
          if (res.ok) {
            this.ctx.audio.playSfx('success');
            this.ctx.toast(`GPS set: ${res.mission.title}`);
            this.phoneDialog.close();
          } else {
            this.ctx.toast(res.reason);
          }
        });
      });
      body.querySelector('[data-cancel-gig]')?.addEventListener('click', () => {
        cancelActiveMission(state);
        this.ctx.toast('Gig cancelled.');
        this.renderPhoneContent();
      });
      return;
    }

    if (this.phoneTab === 'people') {
      const cards = NPC_ROSTER.map((npc) => {
        const score = state.relationships[npc.id] ?? 0;
        const tier = getRelationshipTier(score);
        return `
          <article class="phone-card">
            <div class="row-between">
              <div><strong>${npc.name}</strong><br><small>${npc.role} · ${npc.district}</small></div>
              <span class="tag">${tier} (${score})</span>
            </div>
            <p>"${npc.greeting}"</p>
            <button type="button" class="btn-secondary" data-ping-npc="${npc.id}">Set GPS Pin to ${npc.name}</button>
          </article>`;
      }).join('');
      body.innerHTML = `<div class="stack">${cards}</div>`;
      body.querySelectorAll('[data-ping-npc]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const npc = NPC_ROSTER.find((n) => n.id === btn.dataset.pingNpc);
          if (npc) {
            this.ctx.toast(`${npc.name} hangs out at ${npc.district} (${Math.round(npc.x)}, ${Math.round(npc.y)}).`);
          }
        });
      });
      return;
    }

    if (this.phoneTab === 'empire') {
      const propCards = Object.values(PROPERTIES)
        .map((p) => {
          const owned = state.home.ownedProperties.includes(p.id);
          const isPrimary = state.home.primaryPropertyId === p.id;
          return `
            <article class="phone-card">
              <div class="row-between"><strong>${p.name}</strong><span class="cash-pill">${owned ? 'Owned' : `$${p.price}`}</span></div>
              <p>${p.description} (${p.cols}x${p.rows} tiles, +${p.comfortBonus} Comfort)</p>
              <button type="button" class="btn-primary" data-buy-prop="${p.id}">
                ${isPrimary ? 'Primary Home' : owned ? 'Set Primary' : `Buy $${p.price}`}
              </button>
            </article>`;
        })
        .join('');

      const carCards = Object.values(VEHICLE_TYPES)
        .filter((v) => !v.isPolice && v.price > 0)
        .map((v) => {
          const active = state.home.ownedGarageVehicleType === v.id;
          return `
            <article class="phone-card">
              <div class="row-between"><strong>${v.name}</strong><span class="cash-pill">$${v.price}</span></div>
              <p>Top Speed ${Math.round(v.maxSpeed / 4.2)} mph · Armor ${v.hp}</p>
              <button type="button" class="btn-secondary" data-buy-car="${v.id}">
                ${active ? 'Parked in Garage' : `Deliver to Garage ($${v.price})`}
              </button>
            </article>`;
        })
        .join('');

      const outfitBtns = OUTFITS.map(
        (o) =>
          `<button type="button" class="chip-btn ${state.player.outfit === o.id ? 'selected' : ''}" data-pick-outfit="${o.id}"><span class="dot" style="background:${o.top}"></span>${o.name}</button>`
      ).join('');

      body.innerHTML = `
        <div class="stack">
          <section class="phone-card"><h3>Wardrobe Closet (Free)</h3><div class="row-wrap">${outfitBtns}</div></section>
          <h3>Solaria Real Estate</h3>
          ${propCards}
          <h3>BayMotors Garage Orders</h3>
          ${carCards}
        </div>`;

      body.querySelectorAll('[data-pick-outfit]').forEach((b) => {
        b.addEventListener('click', () => {
          state.player.outfit = b.dataset.pickOutfit;
          this.ctx.audio.playSfx('tap');
          this.renderPhoneContent();
        });
      });

      body.querySelectorAll('[data-buy-prop]').forEach((b) => {
        b.addEventListener('click', () => {
          const res = buyProperty(state, b.dataset.buyProp);
          if (res.ok) {
            this.ctx.audio.playSfx('cash');
            this.ctx.toast(res.purchased ? `Bought ${res.name}! Walk in anytime.` : 'Primary residence updated!');
            this.renderPhoneContent();
          } else {
            this.ctx.toast(res.reason);
          }
        });
      });

      body.querySelectorAll('[data-buy-car]').forEach((b) => {
        b.addEventListener('click', () => {
          const vDef = VEHICLE_TYPES[b.dataset.buyCar];
          if (!vDef) return;
          if (state.home.ownedGarageVehicleType === vDef.id) {
            this.ctx.spawnGarageCar(vDef.id);
            this.ctx.toast(`${vDef.name} ready outside Palms Studio!`);
            return;
          }
          if (state.player.cash < vDef.price) {
            this.ctx.toast(`Need $${vDef.price} cash.`);
            return;
          }
          state.player.cash -= vDef.price;
          state.home.ownedGarageVehicleType = vDef.id;
          this.ctx.spawnGarageCar(vDef.id);
          this.ctx.audio.playSfx('cash');
          this.ctx.toast(`${vDef.name} delivered to your Home Garage!`);
          this.renderPhoneContent();
        });
      });
      return;
    }

    if (this.phoneTab === 'skills') {
      const skillsHtml = Object.entries(state.player.skills)
        .map(([k, s]) => {
          const needed = s.level * 100;
          const pct = Math.min(100, Math.round((s.xp / needed) * 100));
          return `
            <div class="skill-row">
              <div class="row-between"><strong class="cap">${k}</strong><span>Lv ${s.level} (${s.xp}/${needed} XP)</span></div>
              <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
            </div>`;
        })
        .join('');

      const moodHtml = state.player.moodlets.length
        ? state.player.moodlets
            .map((m) => `<span class="mood-pill ${m.tone}">${m.label}</span>`)
            .join('')
        : '<span class="mood-pill">Balanced Mood (1.0x)</span>';

      body.innerHTML = `
        <div class="stack">
          <section class="phone-card">
            <h3>Active Moodlets (${Math.round(state.player.moodMultiplier * 100)}% Payouts)</h3>
            <div class="row-wrap">${moodHtml}</div>
          </section>
          <section class="phone-card">
            <h3>Life & Street Skills</h3>
            <div class="stack">${skillsHtml}</div>
          </section>
          <section class="phone-card">
            <h3>Solaria Bay Record</h3>
            <p>Day ${state.day} · Net Earned $${state.player.totalEarned} · Gigs ${state.stats.gigsFinished} · Heists ${state.stats.heistsPulled} · Peak Heat ${state.stats.topStarsSurvived}★</p>
          </section>
        </div>`;
      return;
    }

    if (this.phoneTab === 'system') {
      const appInfo = AppBridge.getAppInfo();
      const perf = state.settings.performance;
      const snap = this.ctx.getPerformanceSnapshot();
      const stationBtns = RADIO_STATIONS.map(
        (st) =>
          `<button type="button" class="chip-btn ${state.radioStation === st.id ? 'selected' : ''}" data-station="${st.id}">${st.name}</button>`
      ).join('');

      const presetBtns = GRAPHICS_PRESETS.map(
        (pr) =>
          `<button type="button" class="chip-btn ${perf.preset === pr.id ? 'selected' : ''}" data-g-preset="${pr.id}">${pr.name}</button>`
      ).join('');

      const fpsBtns = FPS_OPTIONS.map(
        (f) =>
          `<button type="button" class="chip-btn ${String(perf.targetFps) === f.id ? 'selected' : ''}" data-g-fps="${f.id}">${f.label}</button>`
      ).join('');

      const qualOpts = [{ id: 'auto', name: 'Auto' }, ...Object.values(QUALITY_TIERS)];
      const qualBtns = qualOpts
        .map(
          (q) =>
            `<button type="button" class="chip-btn ${perf.graphicsQuality === q.id ? 'selected' : ''}" data-g-qual="${q.id}">${q.name}</button>`
        )
        .join('');

      const scaleBtns = SCALE_OPTIONS.map(
        (sc) =>
          `<button type="button" class="chip-btn ${String(perf.resolutionScale) === sc.id ? 'selected' : ''}" data-g-scale="${sc.id}">${sc.label}</button>`
      ).join('');

      body.innerHTML = `
        <div class="stack">
          <section class="phone-card highlight">
            <div class="row-between">
              <h3>Performance, Graphics &amp; Frames</h3>
              <span class="tag">${snap.currentFps} FPS · ${snap.effective.name}</span>
            </div>
            <p>Device: <strong>${snap.hw.model}</strong> · ${snap.hw.cpuCores} cores · ${(snap.hw.totalRamMb / 1024).toFixed(1)} GB RAM (Tier: ${snap.hw.tier.toUpperCase()})</p>
            <span class="group-label">Mode Preset</span>
            <div class="row-wrap">${presetBtns}</div>
            <span class="group-label">Frame Rate Target (Active: ${snap.effective.targetFps >= 100 ? 'Uncapped' : snap.effective.targetFps + ' FPS'})</span>
            <div class="row-wrap">${fpsBtns}</div>
            <span class="group-label">Graphics Detail (Active: ${snap.effective.name})</span>
            <div class="row-wrap">${qualBtns}</div>
            <span class="group-label">Render Scale (Active: ${snap.effective.resolutionScale}x)</span>
            <div class="row-wrap">${scaleBtns}</div>
            <div class="row-between" style="margin-top:0.25rem">
              <span>Show Live FPS Counter on HUD</span>
              <button type="button" id="btn-toggle-fps-hud" class="chip-btn ${perf.showFpsHud ? 'selected' : ''}">${perf.showFpsHud ? 'Shown' : 'Hidden'}</button>
            </div>
          </section>
          <section class="phone-card">
            <h3>Radio & Procedural Audio</h3>
            <div class="row-wrap">${stationBtns}</div>
            <label class="range-row">Music Volume <input type="range" id="vol-music" min="0" max="100" value="${Math.round(state.settings.musicVolume * 100)}"></label>
            <label class="range-row">SFX Volume <input type="range" id="vol-sfx" min="0" max="100" value="${Math.round(state.settings.sfxVolume * 100)}"></label>
          </section>
          <section class="phone-card">
            <h3>OTA App Updates (Zero-Ad Direct APK)</h3>
            <p>Installed: <strong>v${appInfo.versionName}</strong> (build ${appInfo.versionCode}) · Platform: ${appInfo.platform}</p>
            <div id="ota-status" class="ota-box">Tap Check for Updates to query GitHub Releases OTA feed.</div>
            <div id="ota-progress-wrap" class="bar-track hidden"><div id="ota-progress-bar" class="bar-fill"></div></div>
            <div class="row-wrap">
              <button type="button" id="btn-check-ota" class="btn-primary">Check for OTA Update</button>
              <button type="button" id="btn-install-ota" class="btn-primary hidden">Download & Install APK</button>
            </div>
          </section>
          <section class="phone-card">
            <h3>Local Save Backup (100% Offline)</h3>
            <div class="row-wrap">
              <button type="button" id="btn-manual-save" class="btn-secondary">Save Now</button>
              <button type="button" id="btn-export-save" class="btn-secondary">Copy Save JSON</button>
              <button type="button" id="btn-import-save" class="btn-secondary">Import Save</button>
              <button type="button" id="btn-reset-game" class="btn-danger">New Life</button>
            </div>
          </section>
        </div>`;

      body.querySelectorAll('[data-g-preset]').forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.dataset.gPreset;
          perf.preset = id;
          if (id !== 'custom') {
            perf.graphicsQuality = 'auto';
            perf.targetFps = 'auto';
            perf.resolutionScale = 'auto';
          }
          this.ctx.onGraphicsChanged();
          this.ctx.audio.playSfx('tap');
          this.renderPhoneContent();
        });
      });

      body.querySelectorAll('[data-g-fps]').forEach((b) => {
        b.addEventListener('click', () => {
          perf.targetFps = b.dataset.gFps;
          if (perf.preset !== 'auto' && perf.preset !== 'custom') perf.preset = 'custom';
          this.ctx.onGraphicsChanged();
          this.ctx.audio.playSfx('tap');
          this.renderPhoneContent();
        });
      });

      body.querySelectorAll('[data-g-qual]').forEach((b) => {
        b.addEventListener('click', () => {
          perf.graphicsQuality = b.dataset.gQual;
          if (perf.preset !== 'auto' && perf.preset !== 'custom') perf.preset = 'custom';
          this.ctx.onGraphicsChanged();
          this.ctx.audio.playSfx('tap');
          this.renderPhoneContent();
        });
      });

      body.querySelectorAll('[data-g-scale]').forEach((b) => {
        b.addEventListener('click', () => {
          perf.resolutionScale = b.dataset.gScale;
          if (perf.preset !== 'auto' && perf.preset !== 'custom') perf.preset = 'custom';
          this.ctx.onGraphicsChanged();
          this.ctx.audio.playSfx('tap');
          this.renderPhoneContent();
        });
      });

      body.querySelector('#btn-toggle-fps-hud')?.addEventListener('click', () => {
        perf.showFpsHud = !perf.showFpsHud;
        this.ctx.onGraphicsChanged();
        this.ctx.audio.playSfx('tap');
        this.renderPhoneContent();
      });

      body.querySelectorAll('[data-station]').forEach((b) => {
        b.addEventListener('click', () => {
          state.radioStation = b.dataset.station;
          this.ctx.audio.setStation(state.radioStation);
          this.ctx.audio.playSfx('tap');
          this.renderPhoneContent();
        });
      });

      body.querySelector('#vol-music')?.addEventListener('input', (e) => {
        state.settings.musicVolume = Number(e.target.value) / 100;
        this.ctx.audio.setVolumes(state.settings.musicVolume, state.settings.sfxVolume);
      });
      body.querySelector('#vol-sfx')?.addEventListener('input', (e) => {
        state.settings.sfxVolume = Number(e.target.value) / 100;
        this.ctx.audio.setVolumes(state.settings.musicVolume, state.settings.sfxVolume);
      });

      body.querySelector('#btn-manual-save')?.addEventListener('click', () => {
        this.ctx.saveNow();
        this.ctx.audio.playSfx('success');
        this.ctx.toast('Game saved safely!');
      });

      body.querySelector('#btn-export-save')?.addEventListener('click', async () => {
        const json = serializeSave(state);
        try {
          await navigator.clipboard.writeText(json);
          this.ctx.toast('Save JSON copied to clipboard!');
        } catch {
          prompt('Copy your backup JSON:', json);
        }
      });

      body.querySelector('#btn-import-save')?.addEventListener('click', () => {
        const raw = prompt('Paste Save JSON:');
        if (!raw) return;
        const loaded = deserializeSave(raw);
        if (loaded) {
          this.ctx.replaceState(loaded);
          this.ctx.saveNow();
          this.ctx.toast('Save restored!');
          this.phoneDialog.close();
        } else {
          this.ctx.toast('Invalid save JSON.');
        }
      });

      body.querySelector('#btn-reset-game')?.addEventListener('click', () => {
        if (confirm('Start a brand new character & life? Current progress will reset.')) {
          AppBridge.clearSave();
          this.phoneDialog.close();
          this.openCreator();
        }
      });

      const otaStatus = body.querySelector('#ota-status');
      const installBtn = body.querySelector('#btn-install-ota');
      const progWrap = body.querySelector('#ota-progress-wrap');
      const progBar = body.querySelector('#ota-progress-bar');

      window.__onOtaProgress = (pct, msg) => {
        progWrap.classList.remove('hidden');
        progBar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
        otaStatus.textContent = msg;
      };

      body.querySelector('#btn-check-ota')?.addEventListener('click', async () => {
        otaStatus.textContent = 'Checking OTA manifest...';
        const res = await AppBridge.checkForUpdate();
        if (!res.ok) {
          otaStatus.textContent = res.error || 'Could not reach OTA endpoint.';
          return;
        }
        if (res.updateAvailable && res.manifest) {
          this.lastOtaManifest = res.manifest;
          otaStatus.innerHTML = `<strong>Update Ready: v${res.manifest.versionName}</strong> (build ${res.manifest.versionCode})<br>${res.manifest.releaseNotes || 'New features & fixes.'}`;
          installBtn.classList.remove('hidden');
        } else {
          otaStatus.textContent = `Up to date! Latest build: v${res.manifest?.versionName || appInfo.versionName}`;
          installBtn.classList.add('hidden');
        }
      });

      installBtn?.addEventListener('click', () => {
        if (!this.lastOtaManifest) return;
        const r = AppBridge.downloadAndInstallUpdate(this.lastOtaManifest);
        if (r.started) {
          otaStatus.textContent = 'Downloading signed APK & verifying SHA-256...';
        }
      });
    }
  }

  openNpcDialog(npcPed) {
    const state = this.ctx.getState();
    const npcDef = NPC_ROSTER.find((n) => n.id === npcPed.namedId);
    if (!npcDef) return;

    const title = document.getElementById('npc-title');
    const body = document.getElementById('npc-body');
    const renderNpc = (replyText = null) => {
      const score = state.relationships[npcDef.id] ?? 0;
      const tier = getRelationshipTier(score);
      title.textContent = `${npcDef.name} · ${npcDef.role}`;
      body.innerHTML = `
        <p class="npc-quote">${replyText || `"${npcDef.greeting}"`}</p>
        <div class="row-between"><span>Relationship: <strong>${tier}</strong></span><span>${score}/100</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.max(0, Math.min(100, (score + 100) / 2))}%"></div></div>
        <div class="row-wrap" style="margin-top:0.75rem">
          <button type="button" class="btn-primary" data-npc-act="chat">Chat (+Rel)</button>
          <button type="button" class="btn-primary" data-npc-act="joke">Tell Joke (+Fun)</button>
          <button type="button" class="btn-secondary" data-npc-act="tip">Gift Coffee ($50)</button>
          <button type="button" class="btn-secondary" data-npc-act="hustle_pitch">Hustle Pitch</button>
          <button type="button" class="btn-danger" data-npc-act="taunt">Rival Banter</button>
        </div>`;

      body.querySelectorAll('[data-npc-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = interactWithNpc(state, npcDef, btn.dataset.npcAct);
          if (res.ok) {
            this.ctx.audio.playSfx(res.cashDelta > 0 ? 'cash' : 'tap');
            renderNpc(res.reply);
          } else {
            this.ctx.toast(res.reason);
          }
        });
      });
    };
    renderNpc();
    this.npcDialog.showModal();
  }

  _initBuildModal() {
    document.getElementById('build-close').addEventListener('click', () => {
      this.buildDialog.close();
    });
  }

  openBuildCatalog() {
    const state = this.ctx.getState();
    const propId = state.player.insidePropertyId;
    if (!propId) {
      this.ctx.toast('Step inside one of your apartments to open Build Catalog!');
      return;
    }

    const cats = ['sleep', 'kitchen', 'bath', 'fun', 'hustle', 'decor'];
    const tabsEl = document.getElementById('build-tabs');
    const listEl = document.getElementById('build-list');
    const floorEl = document.getElementById('build-floors');

    const render = () => {
      tabsEl.innerHTML = cats
        .map(
          (c) =>
            `<button type="button" class="chip-btn cap ${this.buildCategory === c ? 'selected' : ''}" data-bcat="${c}">${c}</button>`
        )
        .join('');

      const curFloor = state.home.properties[propId]?.floorStyle || 'oak';
      floorEl.innerHTML = FLOOR_STYLES.map(
        (f) =>
          `<button type="button" class="chip-btn ${curFloor === f.id ? 'selected' : ''}" data-bfloor="${f.id}">${f.name}${f.price ? ` ($${f.price})` : ''}</button>`
      ).join('');

      listEl.innerHTML = FURNITURE_CATALOG.filter((i) => i.category === this.buildCategory)
        .map(
          (item) => `
            <article class="phone-card">
              <div class="row-between"><strong>${item.name}</strong><span class="cash-pill">$${item.price}</span></div>
              <p>${item.description} (${item.w}x${item.h} tiles)</p>
              <button type="button" class="btn-primary" data-pick-item="${item.id}">Place ($${item.price})</button>
            </article>`
        )
        .join('');

      tabsEl.querySelectorAll('[data-bcat]').forEach((b) => {
        b.addEventListener('click', () => {
          this.buildCategory = b.dataset.bcat;
          render();
        });
      });
      floorEl.querySelectorAll('[data-bfloor]').forEach((b) => {
        b.addEventListener('click', () => {
          const res = setPropertyFloorStyle(state, propId, b.dataset.bfloor);
          if (res.ok) {
            this.ctx.audio.playSfx('cash');
            render();
          } else {
            this.ctx.toast(res.reason);
          }
        });
      });
      listEl.querySelectorAll('[data-pick-item]').forEach((b) => {
        b.addEventListener('click', () => {
          this.ctx.uiState.placingDefId = b.dataset.pickItem;
          this.ctx.uiState.placingRot = 0;
          this.ctx.uiState.selectedFurnitureUid = null;
          this.ctx.toast('Tap any highlighted room tile to place!');
          this.buildDialog.close();
        });
      });
    };

    render();
    this.buildDialog.showModal();
  }

  openMiniGame(mode, titleText, onWin) {
    const title = document.getElementById('minigame-title');
    const hint = document.getElementById('minigame-hint');
    const marker = document.getElementById('minigame-marker');
    const zone = document.getElementById('minigame-zone');
    const tapBtn = document.getElementById('minigame-tap');
    const countEl = document.getElementById('minigame-count');

    title.textContent = titleText;
    let hits = 0;
    const needed = mode === 'heist' ? 3 : 2;
    let pos = 10;
    let dir = 1;
    let targetStart = 38;
    let targetWidth = mode === 'heist' ? 22 : 28;

    const syncZone = () => {
      zone.style.left = `${targetStart}%`;
      zone.style.width = `${targetWidth}%`;
      countEl.textContent = `Pins Unlocked: ${hits} / ${needed}`;
      hint.textContent =
        mode === 'heist'
          ? 'Tap LOCK PIN when the scanner bar crosses the cyan zone!'
          : 'Tap FLIP NOW when the heat needle hits the golden sweet spot!';
    };
    syncZone();

    if (this.minigameTimer) cancelAnimationFrame(this.minigameTimer);
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      pos += dir * dt * (mode === 'heist' ? 115 : 95);
      if (pos >= 96) {
        pos = 96;
        dir = -1;
      } else if (pos <= 2) {
        pos = 2;
        dir = 1;
      }
      marker.style.left = `${pos}%`;
      if (this.minigameDialog.open) {
        this.minigameTimer = requestAnimationFrame(tick);
      }
    };
    this.minigameTimer = requestAnimationFrame(tick);

    tapBtn.onclick = () => {
      if (pos >= targetStart && pos <= targetStart + targetWidth) {
        hits += 1;
        this.ctx.audio.playSfx('cash');
        AppBridge.haptic('medium', this.ctx.getState().settings.haptics);
        if (hits >= needed) {
          this.minigameDialog.close();
          onWin?.(true);
          return;
        }
        targetStart = 18 + Math.floor(Math.random() * 54);
        syncZone();
      } else {
        this.ctx.audio.playSfx('hit');
        AppBridge.haptic('light', this.ctx.getState().settings.haptics);
        hint.textContent = 'Missed timing! Keep eyes on the sweet spot...';
      }
    };

    this.minigameDialog.showModal();
  }
}
