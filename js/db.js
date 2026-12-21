/**
 * BirdyDB – Lokale Echtzeit-Persistenz auf dem iPhone (IndexedDB + Fallback)
 * Erfüllt FR-1.1 bis FR-1.4, FR-4.2 sowie NFR-2 (100 % lokale Datenhaltung ohne Server).
 */
(function () {
  'use strict';

  const DB_NAME = 'birdy_db';
  const DB_VERSION = 1;
  const STORE_WALKS = 'walks';
  const FALLBACK_KEY = 'birdy_walks_fallback_v1';

  let dbPromise = null;

  function generateUUID() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  /**
   * Erzeugt ISO-8601 Zeitstempel mit lokalem Zeitzonen-Offset gemäß Kapitel 5:
   * z. B. "2026-12-21T08:30:12+01:00"
   */
  function formatLocalISO(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    const year = d.getFullYear();
    const month = pad2(d.getMonth() + 1);
    const day = pad2(d.getDate());
    const hours = pad2(d.getHours());
    const mins = pad2(d.getMinutes());
    const secs = pad2(d.getSeconds());

    const tzOffsetMin = -d.getTimezoneOffset();
    const sign = tzOffsetMin >= 0 ? '+' : '-';
    const absMin = Math.abs(tzOffsetMin);
    const offH = pad2(Math.floor(absMin / 60));
    const offM = pad2(absMin % 60);

    return `${year}-${month}-${day}T${hours}:${mins}:${secs}${sign}${offH}:${offM}`;
  }

  function formatLocalDate(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function formatGermanDate(isoDateOrTimestamp) {
    if (!isoDateOrTimestamp) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(isoDateOrTimestamp)) {
      const [y, m, d] = isoDateOrTimestamp.split('-');
      return `${d}.${m}.${y}`;
    }
    const d = new Date(isoDateOrTimestamp);
    if (Number.isNaN(d.getTime())) return isoDateOrTimestamp;
    return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`;
  }

  function formatTimeHHMM(isoTimestamp, includeSeconds = false) {
    if (!isoTimestamp) return '–';
    const d = new Date(isoTimestamp);
    if (Number.isNaN(d.getTime())) return '–';
    const base = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    return includeSeconds ? `${base}:${pad2(d.getSeconds())}` : base;
  }

  function defaultWalkName(date = new Date()) {
    return `Spaziergang am ${formatGermanDate(formatLocalDate(date))}`;
  }

  function readFallbackMap() {
    try {
      const raw = localStorage.getItem(FALLBACK_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function writeFallbackMap(map) {
    try {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(map));
    } catch (_) {
      // Speicher voll oder blockiert
    }
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_WALKS)) {
            const store = db.createObjectStore(STORE_WALKS, { keyPath: 'id' });
            store.createIndex('start_time', 'start_time', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
    return dbPromise;
  }

  async function getAllWalks() {
    const db = await openDB();
    let walks = [];
    if (db) {
      walks = await new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE_WALKS, 'readonly');
          const req = tx.objectStore(STORE_WALKS).getAll();
          req.onsuccess = () => resolve(req.result || []);
          req.onerror = () => resolve(Object.values(readFallbackMap()));
        } catch (_) {
          resolve(Object.values(readFallbackMap()));
        }
      });
    } else {
      walks = Object.values(readFallbackMap());
    }

    // Chronologisch absteigend (neueste zuerst, FR-1.1)
    walks.sort((a, b) => {
      const ta = new Date(a.start_time || a.date || 0).getTime();
      const tb = new Date(b.start_time || b.date || 0).getTime();
      return tb - ta;
    });
    return walks;
  }

  async function getWalk(id) {
    if (!id) return null;
    const db = await openDB();
    if (db) {
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE_WALKS, 'readonly');
          const req = tx.objectStore(STORE_WALKS).get(id);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(readFallbackMap()[id] || null);
        } catch (_) {
          resolve(readFallbackMap()[id] || null);
        }
      });
    }
    return readFallbackMap()[id] || null;
  }

  async function saveWalk(walk) {
    if (!walk || !walk.id) throw new Error('Ungültiger Spaziergang');
    const copy = JSON.parse(JSON.stringify(walk));
    if (!Array.isArray(copy.entries)) copy.entries = [];

    // Immer parallel im Fallback spiegeln für maximale Datensicherheit (FR-1.3)
    const map = readFallbackMap();
    map[copy.id] = copy;
    writeFallbackMap(map);

    const db = await openDB();
    if (db) {
      await new Promise((resolve, reject) => {
        try {
          const tx = db.transaction(STORE_WALKS, 'readwrite');
          tx.objectStore(STORE_WALKS).put(copy);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        } catch (err) {
          resolve();
        }
      });
    }
    return copy;
  }

  async function createWalk(name) {
    const now = new Date();
    const walk = {
      id: generateUUID(),
      name: (name || '').trim() || defaultWalkName(now),
      date: formatLocalDate(now),
      start_time: formatLocalISO(now),
      end_time: null,
      imported: false,
      entries: []
    };
    return saveWalk(walk);
  }

  async function deleteWalk(id) {
    const map = readFallbackMap();
    delete map[id];
    writeFallbackMap(map);

    const db = await openDB();
    if (db) {
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE_WALKS, 'readwrite');
          tx.objectStore(STORE_WALKS).delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (_) {
          resolve();
        }
      });
    }
  }

  async function addEntry(walkId, entryInput) {
    const walk = await getWalk(walkId);
    if (!walk) throw new Error('Spaziergang nicht gefunden');

    const now = new Date();
    const entry = {
      id: entryInput.id || `e_${generateUUID().slice(0, 8)}`,
      timestamp: entryInput.timestamp || formatLocalISO(now),
      species_de: entryInput.species_de || 'Unbekannter Vogel',
      icon: entryInput.icon || 'Unbekannt.png',
      count: Math.max(1, parseInt(entryInput.count, 10) || 1),
      observation_type: entryInput.observation_type || 'unbestimmt',
      lat: typeof entryInput.lat === 'number' ? Number(entryInput.lat.toFixed(6)) : null,
      lon: typeof entryInput.lon === 'number' ? Number(entryInput.lon.toFixed(6)) : null,
      accuracy_m:
        typeof entryInput.accuracy_m === 'number' ? Number(entryInput.accuracy_m.toFixed(1)) : null,
      raw_transcript: entryInput.raw_transcript || ''
    };

    walk.entries.push(entry);
    const savedWalk = await saveWalk(walk);
    return { walk: savedWalk, entry };
  }

  async function updateEntry(walkId, entryId, patch) {
    const walk = await getWalk(walkId);
    if (!walk) return null;
    const idx = walk.entries.findIndex((e) => e.id === entryId);
    if (idx === -1) return null;

    const current = walk.entries[idx];
    const updated = { ...current, ...patch };
    if (updated.count !== undefined) {
      updated.count = Math.max(1, parseInt(updated.count, 10) || 1);
    }
    if (typeof updated.lat === 'number') updated.lat = Number(updated.lat.toFixed(6));
    if (typeof updated.lon === 'number') updated.lon = Number(updated.lon.toFixed(6));
    if (typeof updated.accuracy_m === 'number') {
      updated.accuracy_m = Number(updated.accuracy_m.toFixed(1));
    }

    walk.entries[idx] = updated;
    const savedWalk = await saveWalk(walk);
    return { walk: savedWalk, entry: updated };
  }

  async function deleteEntry(walkId, entryId) {
    const walk = await getWalk(walkId);
    if (!walk) return null;
    walk.entries = walk.entries.filter((e) => e.id !== entryId);
    return saveWalk(walk);
  }

  function computeWalkStats(walk) {
    const entries = Array.isArray(walk?.entries) ? walk.entries : [];
    let totalBirds = 0;
    let geoCount = 0;
    const bySpecies = new Map();

    for (const e of entries) {
      const c = Math.max(1, parseInt(e.count, 10) || 1);
      totalBirds += c;
      if (typeof e.lat === 'number' && typeof e.lon === 'number') {
        geoCount++;
      }
      const key = e.species_de || 'Unbekannter Vogel';
      if (!bySpecies.has(key)) {
        bySpecies.set(key, {
          species_de: key,
          icon: e.icon || 'Unbekannt.png',
          totalCount: 0,
          entryCount: 0,
          gesehenCount: 0,
          gehoertCount: 0
        });
      }
      const group = bySpecies.get(key);
      group.totalCount += c;
      group.entryCount += 1;
      if (e.observation_type === 'gesehen') group.gesehenCount += c;
      if (e.observation_type === 'gehört') group.gehoertCount += c;
    }

    const speciesSummary = Array.from(bySpecies.values()).sort((a, b) => {
      if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
      return a.species_de.localeCompare(b.species_de, 'de');
    });

    // Dauer berechnen
    let durationLabel = '';
    if (walk?.start_time) {
      const tStart = new Date(walk.start_time).getTime();
      const tEnd = walk.end_time ? new Date(walk.end_time).getTime() : Date.now();
      if (!Number.isNaN(tStart) && !Number.isNaN(tEnd) && tEnd >= tStart) {
        const mins = Math.round((tEnd - tStart) / 60000);
        if (mins < 60) {
          durationLabel = `${mins} Min.`;
        } else {
          const h = Math.floor(mins / 60);
          const m = mins % 60;
          durationLabel = m > 0 ? `${h} Std. ${m} Min.` : `${h} Std.`;
        }
      }
    }

    return {
      totalBirds,
      speciesCount: speciesSummary.length,
      entryCount: entries.length,
      geoCount,
      speciesSummary,
      durationLabel
    };
  }

  window.BirdyDB = {
    init: openDB,
    generateUUID,
    formatLocalISO,
    formatLocalDate,
    formatGermanDate,
    formatTimeHHMM,
    defaultWalkName,
    getAllWalks,
    getWalk,
    saveWalk,
    createWalk,
    deleteWalk,
    addEntry,
    updateEntry,
    deleteEntry,
    computeWalkStats
  };
})();
