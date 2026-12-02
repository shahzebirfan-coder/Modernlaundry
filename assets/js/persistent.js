/* ============================================================
   Persistent Storage System
   1. Requests "persistent storage" permission (browser wont auto-clear)
   2. Backs up critical settings to IndexedDB (survives cache clears)
   3. Auto-restores from Firebase on every page load if storage is empty
   ============================================================ */

const Persistent = {
  /* === 1. Request browser to mark storage as persistent === */
  async requestPersistence() {
    if (!navigator.storage || !navigator.storage.persist) return false;
    try {
      const isAlreadyPersistent = await navigator.storage.persisted();
      if (isAlreadyPersistent) {
        console.log('[Persistent] Storage already persistent ✓');
        return true;
      }
      const granted = await navigator.storage.persist();
      if (granted) {
        console.log('[Persistent] Storage now persistent ✓');
      } else {
        console.warn('[Persistent] Storage NOT persistent — browser may clear data');
      }
      return granted;
    } catch (e) {
      console.warn('[Persistent] Persistence check failed:', e);
      return false;
    }
  },

  /* === 2. Show storage quota info === */
  async getStorageInfo() {
    if (!navigator.storage || !navigator.storage.estimate) return null;
    try {
      const est = await navigator.storage.estimate();
      const used = Math.round((est.usage || 0) / 1024);
      const quota = Math.round((est.quota || 0) / 1024 / 1024);
      const isPersistent = await navigator.storage.persisted();
      return { used, quota, isPersistent };
    } catch (e) { return null; }
  },

  /* === 3. Backup critical settings to IndexedDB === */
  CRITICAL_KEYS: [
    'mrLaundryDB',            // users[] here carry NO passwords (hashed vault instead)
    'mrLaundryFirebaseCfg',
    'mrLaundryShopId',
    'mrLaundryCloudEnabled',
    'mrLaundryGDriveClientId',
    'mrLaundryActiveBranch',
    'mdcVaultV1',             // password verifiers (one-way)
    'mdcCodeVaultV1',         // IT-admin / master code / live PIN verifiers
    'mdcVaultSeed'
  ],
  // Never mirrored: the live session, UI prefs, and anything token-ish.

  _db: null,

  async openIDB() {
    if (this._db) return this._db;
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('mrLaundryBackup', 1);
      req.onerror = () => reject(req.error);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = () => { this._db = req.result; resolve(req.result); };
    });
  },

  async idbSet(key, value) {
    try {
      const db = await this.openIDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(['kv'], 'readwrite');
        tx.objectStore('kv').put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) { console.warn('[Persistent] idbSet failed:', e); }
  },

  async idbGet(key) {
    try {
      const db = await this.openIDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(['kv'], 'readonly');
        const r = tx.objectStore('kv').get(key);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    } catch (e) { return null; }
  },

  /* Older builds mirrored 'mrLaundrySession' (and password-bearing DB rows)
     into IndexedDB. Wipe those keys once so nothing stale stays behind. */
  async purgeLegacy() {
    try {
      const db = await this.openIDB();
      if (!db) return;
      await new Promise((resolve) => {
        const tx = db.transaction(['kv'], 'readwrite');
        ['mrLaundrySession', '_lastBackup'].forEach(k => { try { tx.objectStore('kv').delete(k); } catch (e) {} });
        tx.oncomplete = resolve; tx.onerror = resolve; tx.onabort = resolve;
      });
    } catch (e) {}
  },

  /* ============================================================
     🛟 RESCUE SNAPSHOT — "client ka data kabhi na jaye"
     ============================================================
     Poora DB (localStorage `mrLaundryDB`) IndexedDB me bhi rakh dete hain —
     browser cache clear ho jaye, localStorage quota bhar jaye, ya koi ghalti se
     DB reset ho jaye to bhi purana data mil jata hai (Settings → Data Recovery).
     CRITICAL_KEYS me pehle se `mrLaundryDB` hai, magar ye extra slotted copy
     (`db_rescue_*`) 3 dafa rakhti hai taake ek kharab copy sab kuch na le do. */
  async rescueSnapshot() {
    try {
      const raw = localStorage.getItem('mrLaundryDB');
      if (!raw || raw.length < 200) return false;
      const stamp = new Date().toISOString();
      await this.idbSet('db_rescue_' + stamp, raw);
      await this.idbSet('db_rescue_latest', raw);
      await this.idbSet('db_rescue_at', stamp);
      /* purani copies: sirf 3 rakhne hain */
      try {
        const db = await this.openIDB();
        if (db) {
          const keys = await new Promise((res) => {
            const tx = db.transaction(['kv'], 'readonly');
            const rq = tx.objectStore('kv').getAllKeys();
            rq.onsuccess = () => res(rq.result || []);
            rq.onerror = () => res([]);
          });
          const old = keys.filter(k => /^db_rescue_\d/.test(k)).sort();
          const drop = old.slice(0, Math.max(0, old.length - 3));
          if (drop.length) {
            const tx2 = db.transaction(['kv'], 'readwrite');
            drop.forEach(k => { try { tx2.objectStore('kv').delete(k); } catch (e) {} });
          }
        }
      } catch (e) {}
      return true;
    } catch (e) { console.warn('[Persistent] rescue snapshot failed', e); return false; }
  },

  /* Rescue se wapas laane ke liye (Settings → Data Recovery) */
  async rescueList() {
    try {
      const db = await this.openIDB();
      if (!db) return [];
      const keys = await new Promise((res) => {
        const tx = db.transaction(['kv'], 'readonly');
        const rq = tx.objectStore('kv').getAllKeys();
        rq.onsuccess = () => res(rq.result || []);
        rq.onerror = () => res([]);
      });
      return keys.filter(k => /^db_rescue_/.test(k) && k !== 'db_rescue_latest' && k !== 'db_rescue_at');
    } catch (e) { return []; }
  },

  async rescueRestore(key) {
    try {
      const raw = await this.idbGet(key || 'db_rescue_latest');
      if (!raw) return false;
      JSON.parse(raw);                       /* valid JSON? */
      localStorage.setItem('mrLaundryDB', raw);
      return true;
    } catch (e) { return false; }
  },

  /* Backup all critical localStorage keys to IndexedDB */
  async backupAll() {
    for (const key of this.CRITICAL_KEYS) {
      const val = localStorage.getItem(key);
      if (val !== null) await this.idbSet(key, val);
    }
    await this.idbSet('_lastBackup', new Date().toISOString());
    console.log('[Persistent] Backup to IndexedDB complete');
  },

  /* Restore from IndexedDB if localStorage is empty */
  async restoreIfNeeded() {
    let restored = 0;
    for (const key of this.CRITICAL_KEYS) {
      if (localStorage.getItem(key) === null) {
        const val = await this.idbGet(key);
        if (val !== null && val !== undefined) {
          localStorage.setItem(key, val);
          restored++;
        }
      }
    }
    if (restored > 0) {
      console.log(`[Persistent] Restored ${restored} keys from IndexedDB`);
      return restored;
    }
    return 0;
  }
};

/* === Auto-run on page load === */
(async function initPersistent() {
  if (typeof window === 'undefined') return;

  // Step 1: Try to restore lost settings from IndexedDB BEFORE app loads
  try {
    const restored = await Persistent.restoreIfNeeded();
    if (restored > 0) {
      console.log('[Persistent] Restored lost settings — reloading page...');
      // Soft reload to apply restored DB
      setTimeout(() => location.reload(), 300);
      return;
    }
  } catch (e) {}

  // Step 1b: drop pre-vault leftovers (plaintext session / passwords)
  try { await Persistent.purgeLegacy(); } catch (e) {}

  // Step 2: Request persistent storage permission
  await Persistent.requestPersistence();

  // Step 2b: pehla rescue snapshot + har 2 minute me (data kabhi na jaye)
  try { await Persistent.rescueSnapshot(); } catch (e) {}
  setInterval(() => { Persistent.backupAll(); Persistent.rescueSnapshot(); }, 120000);

  // Step 3: Backup every 30 seconds (in case settings change)
  setInterval(() => Persistent.backupAll(), 30000);

  // Step 4: Backup before window closes
  window.addEventListener('beforeunload', () => {
    Persistent.CRITICAL_KEYS.forEach(key => {
      const val = localStorage.getItem(key);
      if (val !== null) Persistent.idbSet(key, val);
    });
  });

  // Step 5: Backup on visibility change (when user switches tab/app)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') Persistent.backupAll();
  });

  // Initial backup after 5 seconds
  setTimeout(() => Persistent.backupAll(), 5000);
})();

/* === Helper: show storage status to admin === */
function showStorageStatus() {
  Persistent.getStorageInfo().then(info => {
    if (!info) return alert('Storage API not available');
    const msg = `📊 Browser Storage Status:\n\n` +
      `✅ Persistent: ${info.isPersistent ? 'YES — data will not be auto-cleared' : 'NO — browser may clear data'}\n` +
      `📦 Used: ${info.used} KB\n` +
      `💾 Available: ${info.quota} MB\n\n` +
      `${info.isPersistent ? '🎉 Your data is safe!' : '⚠️ Click "Enable Persistent Storage" to prevent data loss'}`;
    alert(msg);
  });
}
