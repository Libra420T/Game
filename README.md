# Palm Coast: Life & Hustle

An original, **100% ad-free, free-to-play, copyright-free, offline-capable** open-world life & action sandbox for Android mobile devices — blending open-world driving, wanted-star pursuits, and city hustles with customizable apartment living, Sim-style needs, relationships, skills, and furniture building.

## Highlights

- **Zero Ads, Zero Paywalls, Zero Copyright**: All visuals, 2.5D city rendering, vehicles, characters, UI, and 3 procedural radio stations + SFX are generated in real time with Canvas 2D and the Web Audio API.
- **GTA-Style Open World (`Solaria Bay`)**:
  - Multi-district coastal city (Palms Heights, Oceanfront Strip & Beach, Neon Downtown, Sunset Docks, BayMotors Auto Shop)
  - Arcade-drift driving physics, live NPC traffic, vehicle hijacking, headlights, tire marks, and 1–5★ Police Heat chases
  - Story arc + infinite radiant side hustles via your in-game Smartphone (Deliveries, Repo Runs, Vault Heist mini-game, Street Races)
- **Sims-Style Life Simulation**:
  - 6 live Needs (Energy, Hunger, Hygiene, Fun, Social, Comfort) + Moodlet buffs (+25% payouts & XP when Thriving)
  - Seamless walkable interiors (Starter Studio, Oceanfront Penthouse, Sunset Loft) with interactive **Build & Buy** grid placement, rotation, and flooring styles
  - Character customization, wardrobe closet, skills (Driving, Fitness, Charisma, Cooking, Hustle), and named NPC relationships
- **Mobile-First & Native Android**:
  - Multi-touch adaptive virtual thumbstick + context-sensitive right action pad + full keyboard fallback
  - Native Android haptics, persistent native save storage (`SharedPreferences`), edge-to-edge fullscreen, and built-in **OTA Self-Updater** with SHA-256 verification and `FileProvider` package installation

## Repository Structure

```text
├── game/                   # Self-contained ES module game (Canvas 2D + Web Audio)
├── tests/                  # Node unit tests for core game simulation & state
├── android/                # Native Android Kotlin shell + WebViewAssetLoader + OTA Updater
├── web-portal/             # Mobile OTA download & web preview portal template (GitHub Pages)
├── scripts/                # Asset sync & verification scripts
└── .github/workflows/      # CI tests, signed Release APK builds, and OTA publishing
```

## Local Development & Verification

```bash
# Run core simulation unit tests
node --test tests/*.test.mjs

# Sync game assets into the Android app bundle
./scripts/sync-web-assets.sh

# Build & test Android app (requires Android SDK)
cd android && ./gradlew testDebugUnitTest assembleDebug
```

## OTA Updates Architecture

Every push to `main` (or version tag `v*`) triggers GitHub Actions to:
1. Run simulation unit tests, asset sync checks, and Android unit tests + lint.
2. Build and sign a release APK using the persisted signing keystore in GitHub Actions Secrets (ensuring seamless in-place upgrades with data preserved).
3. Verify the APK signature with `apksigner verify` and compute its SHA-256 digest.
4. Publish a GitHub Release with the signed `.apk` attached.
5. Update GitHub Pages (`ota/manifest.json` and the mobile download portal) so existing installs receive the update directly inside the in-game Phone **System Update** app.
