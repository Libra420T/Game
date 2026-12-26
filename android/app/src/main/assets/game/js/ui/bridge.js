// Native Android bridge + offline web fallback for Saves, Haptics, and OTA Updates

const STORAGE_KEY = 'palm_coast_save_v1';
export const DEFAULT_OTA_MANIFEST_URL = 'https://libra420t.github.io/Game/ota/manifest.json';

export const AppBridge = {
  isAndroidNative() {
    return typeof window !== 'undefined' && typeof window.AndroidBridge === 'object' && window.AndroidBridge !== null;
  },

  getAppInfo() {
    if (this.isAndroidNative() && typeof window.AndroidBridge.getAppInfo === 'function') {
      try {
        return JSON.parse(window.AndroidBridge.getAppInfo());
      } catch {
        // Fallback below
      }
    }
    return {
      platform: 'web',
      versionCode: 1,
      versionName: '1.0.0-web',
      packageName: 'web.preview',
      otaSupported: false,
      manifestUrl: DEFAULT_OTA_MANIFEST_URL,
    };
  },

  getDeviceHardwareInfo() {
    if (this.isAndroidNative() && typeof window.AndroidBridge.getDeviceHardwareInfo === 'function') {
      try {
        return JSON.parse(window.AndroidBridge.getDeviceHardwareInfo());
      } catch {
        // Fallback below
      }
    }
    return null;
  },

  saveGame(jsonStr) {
    try {
      localStorage.setItem(STORAGE_KEY, jsonStr);
    } catch {
      // Ignore private-mode storage error
    }
    if (this.isAndroidNative() && typeof window.AndroidBridge.saveGame === 'function') {
      try {
        window.AndroidBridge.saveGame(jsonStr);
      } catch {
        // Ignore bridge save error
      }
    }
  },

  loadGame() {
    if (this.isAndroidNative() && typeof window.AndroidBridge.loadGame === 'function') {
      try {
        const nativeSave = window.AndroidBridge.loadGame();
        if (nativeSave && nativeSave.length > 2) return nativeSave;
      } catch {
        // Fallback to localStorage
      }
    }
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  },

  clearSave() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    if (this.isAndroidNative() && typeof window.AndroidBridge.clearSave === 'function') {
      try {
        window.AndroidBridge.clearSave();
      } catch {
        // Ignore
      }
    }
  },

  haptic(kind = 'light', enabled = true) {
    if (!enabled) return;
    if (this.isAndroidNative() && typeof window.AndroidBridge.haptic === 'function') {
      try {
        window.AndroidBridge.haptic(kind);
        return;
      } catch {
        // Fallback to web vibrate
      }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const ms = kind === 'heavy' ? 35 : kind === 'medium' ? 18 : 10;
      navigator.vibrate(ms);
    }
  },

  async checkForUpdate() {
    const info = this.getAppInfo();
    if (this.isAndroidNative() && typeof window.AndroidBridge.checkForUpdate === 'function') {
      return new Promise((resolve) => {
        window.__onOtaCheckResult = (payload) => {
          resolve(payload);
        };
        try {
          window.AndroidBridge.checkForUpdate();
        } catch (err) {
          resolve({ ok: false, error: String(err) });
        }
      });
    }

    // Web preview fallback check against GitHub Pages OTA manifest
    try {
      const resp = await fetch(`${DEFAULT_OTA_MANIFEST_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const manifest = await resp.json();
      return {
        ok: true,
        currentVersionCode: info.versionCode,
        currentVersionName: info.versionName,
        updateAvailable: Number(manifest.versionCode || 0) > Number(info.versionCode || 0),
        manifest,
      };
    } catch (err) {
      return {
        ok: false,
        currentVersionCode: info.versionCode,
        currentVersionName: info.versionName,
        error: `Offline or OTA feed not published yet (${err.message}).`,
      };
    }
  },

  downloadAndInstallUpdate(manifest) {
    if (!manifest?.apkUrl) return { ok: false, error: 'Missing APK URL in manifest.' };
    if (this.isAndroidNative() && typeof window.AndroidBridge.downloadAndInstallUpdate === 'function') {
      window.AndroidBridge.downloadAndInstallUpdate(
        String(manifest.apkUrl),
        String(manifest.sha256 || ''),
        String(manifest.versionName || 'latest')
      );
      return { ok: true, started: true };
    }
    window.open(manifest.apkUrl, '_blank', 'noopener');
    return { ok: true, openedBrowser: true };
  },
};
