/**
 * BirdyGPS – GPS-Vorwärmung & automatische Koordinaten-Nachschärfung
 * Erfüllt FR-3.1 bis FR-3.4:
 * - Startet GPS-Ortung sofort beim Öffnen der App (FR-3.3 Vorwärmung)
 * - Nachschärfung: Trifft bis zu 10 Sek. nach dem Einsprechen ein genauerer GPS-Wert ein,
 *   wird der gerade erstellte Eintrag automatisch aktualisiert (FR-3.3)
 * - Fehlertolerant ohne GPS: Speichert Einträge zuverlässig ohne Blockade (FR-3.4)
 */
(function () {
  'use strict';

  const MAX_FIX_AGE_MS = 60000;
  const REFINEMENT_WINDOW_MS = 10000;

  let watchId = null;
  let latestFix = null; // { lat, lon, accuracy_m, timestampMs }
  let status = 'idle'; // 'idle' | 'warming' | 'ready' | 'coarse' | 'denied' | 'unavailable'
  const statusListeners = new Set();
  const pendingRefinements = new Map(); // key -> { walkId, entryId, bestAccuracy, expiresAt, onRefine }

  function notifyListeners() {
    const snapshot = getStatus();
    for (const fn of statusListeners) {
      try {
        fn(snapshot);
      } catch (_) {}
    }
  }

  function getStatus() {
    const freshFix = getFreshFix();
    return {
      status,
      fix: freshFix,
      label: formatStatusLabel(status, freshFix)
    };
  }

  function formatStatusLabel(st, fix) {
    if (fix) {
      const acc = Math.round(fix.accuracy_m);
      return `GPS ±${acc} m`;
    }
    switch (st) {
      case 'warming':
        return 'GPS sucht…';
      case 'denied':
        return 'GPS blockiert';
      case 'unavailable':
        return 'Kein GPS';
      default:
        return 'GPS bereit';
    }
  }

  function getFreshFix() {
    if (!latestFix) return null;
    if (Date.now() - latestFix.timestampMs > MAX_FIX_AGE_MS) {
      return null;
    }
    return latestFix;
  }

  function handlePosition(pos) {
    if (!pos || !pos.coords) return;
    const { latitude, longitude, accuracy } = pos.coords;
    if (typeof latitude !== 'number' || typeof longitude !== 'number') return;

    const acc = typeof accuracy === 'number' && accuracy > 0 ? accuracy : 25;
    latestFix = {
      lat: Number(latitude.toFixed(6)),
      lon: Number(longitude.toFixed(6)),
      accuracy_m: Number(acc.toFixed(1)),
      timestampMs: Date.now()
    };

    status = acc <= 25 ? 'ready' : 'coarse';
    notifyListeners();
    processRefinements(latestFix);
  }

  function handleError(err) {
    if (err && err.code === 1) {
      status = 'denied';
    } else if (!getFreshFix()) {
      status = 'unavailable';
    }
    notifyListeners();
  }

  function processRefinements(fix) {
    const now = Date.now();
    for (const [key, item] of pendingRefinements.entries()) {
      if (now > item.expiresAt) {
        pendingRefinements.delete(key);
        continue;
      }

      const hadNoFix = item.bestAccuracy === null || item.bestAccuracy === undefined;
      const isMuchBetter =
        !hadNoFix &&
        fix.accuracy_m < item.bestAccuracy - 2.5 &&
        fix.accuracy_m <= item.bestAccuracy * 0.78;

      if (hadNoFix || isMuchBetter) {
        item.bestAccuracy = fix.accuracy_m;
        try {
          item.onRefine({
            lat: fix.lat,
            lon: fix.lon,
            accuracy_m: fix.accuracy_m
          });
        } catch (_) {}
      }
    }
  }

  function startWarmup() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      status = 'unavailable';
      notifyListeners();
      return;
    }
    if (watchId !== null) return;

    status = 'warming';
    notifyListeners();

    try {
      watchId = navigator.geolocation.watchPosition(handlePosition, handleError, {
        enableHighAccuracy: true,
        maximumAge: 4000,
        timeout: 15000
      });
    } catch (_) {
      status = 'unavailable';
      notifyListeners();
    }
  }

  function stopWarmup() {
    if (watchId !== null && navigator.geolocation) {
      try {
        navigator.geolocation.clearWatch(watchId);
      } catch (_) {}
      watchId = null;
    }
  }

  function getSnapshotForNewEntry() {
    const fix = getFreshFix();
    if (!fix) {
      // Falls GPS eingeschlafen ist, neu anstoßen
      if (status !== 'denied') {
        try {
          navigator.geolocation?.getCurrentPosition(handlePosition, handleError, {
            enableHighAccuracy: true,
            maximumAge: 3000,
            timeout: 8000
          });
        } catch (_) {}
      }
      return { lat: null, lon: null, accuracy_m: null };
    }
    return {
      lat: fix.lat,
      lon: fix.lon,
      accuracy_m: fix.accuracy_m
    };
  }

  /**
   * Registriert einen gerade angelegten Eintrag für 10 Sekunden zur GPS-Nachschärfung (FR-3.3).
   */
  function registerForRefinement(walkId, entryId, initialAccuracy, onRefine) {
    const key = `${walkId}:${entryId}`;
    pendingRefinements.set(key, {
      walkId,
      entryId,
      bestAccuracy: typeof initialAccuracy === 'number' ? initialAccuracy : null,
      expiresAt: Date.now() + REFINEMENT_WINDOW_MS,
      onRefine
    });

    setTimeout(() => {
      pendingRefinements.delete(key);
    }, REFINEMENT_WINDOW_MS + 300);
  }

  function onStatusChange(fn) {
    statusListeners.add(fn);
    fn(getStatus());
    return () => statusListeners.delete(fn);
  }

  // Bei Rückkehr aus dem iPhone-Sperrbildschirm GPS sofort auffrischen (Kapitel 3 Schritt 2)
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        if (watchId === null) {
          startWarmup();
        } else if (!getFreshFix() && status !== 'denied') {
          status = 'warming';
          notifyListeners();
        }
      }
    });
  }

  window.BirdyGPS = {
    startWarmup,
    stopWarmup,
    getStatus,
    getSnapshotForNewEntry,
    registerForRefinement,
    onStatusChange
  };
})();
