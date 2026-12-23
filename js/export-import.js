/**
 * BirdyExportImport – Austauschformat (.birdy.json), 1-Klick-WhatsApp-Link, CSV, Textbericht & Backup
 * Erfüllt FR-5.1 bis FR-5.4 sowie das exakte JSON-Schema aus Kapitel 5.
 */
(function () {
  'use strict';

  function sanitizeFilename(name) {
    return (
      (name || 'spaziergang')
        .trim()
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
        .replace(/\s+/g, '_')
        .slice(0, 60) || 'spaziergang'
    );
  }

  /**
   * Erzeugt das exakte Austauschformat aus Kapitel 5 (.birdy.json)
   */
  function serializeWalkPayload(walk) {
    return {
      format: 'birdy-walk',
      version: 1,
      walk: {
        id: walk.id,
        name: walk.name,
        date: walk.date,
        start_time: walk.start_time,
        end_time: walk.end_time || null,
        ebird: walk.ebird
          ? {
              generated_at: walk.ebird.generated_at || null,
              exported_at: walk.ebird.exported_at || null,
              filename: walk.ebird.filename || null,
              species_count: walk.ebird.species_count || 0,
              bird_count: walk.ebird.bird_count || 0,
              omitted_unknown_birds: walk.ebird.omitted_unknown_birds || 0,
              meta: walk.ebird.meta || null
            }
          : null,
        entries: (walk.entries || []).map((e) => ({
          id: e.id,
          timestamp: e.timestamp,
          species_de: e.species_de,
          icon: e.icon || `${e.species_de}.png`,
          count: e.count,
          observation_type: e.observation_type || 'unbestimmt',
          lat: typeof e.lat === 'number' ? e.lat : null,
          lon: typeof e.lon === 'number' ? e.lon : null,
          accuracy_m: typeof e.accuracy_m === 'number' ? e.accuracy_m : null,
          raw_transcript: e.raw_transcript || ''
        }))
      }
    };
  }

  function serializeBackupPayload(walks) {
    return {
      format: 'birdy-backup',
      version: 1,
      exported_at: window.BirdyDB.formatLocalISO(new Date()),
      walks: walks.map((w) => serializeWalkPayload(w).walk)
    };
  }

  /**
   * Erzeugt einen gut lesbaren Textbericht für Empfänger ohne Birdy-App (FR-5.3)
   */
  function buildReadableReport(walk) {
    const stats = window.BirdyDB.computeWalkStats(walk);
    const dateStr = window.BirdyDB.formatGermanDate(walk.date || walk.start_time);
    const startStr = window.BirdyDB.formatTimeHHMM(walk.start_time);
    const endStr = walk.end_time ? window.BirdyDB.formatTimeHHMM(walk.end_time) : 'laufend';

    const lines = [
      `🐦 Birdy Vogelzählung: ${walk.name}`,
      `📅 Datum: ${dateStr} (${startStr} – ${endStr} Uhr)`,
      `📊 Ergebnis: ${stats.totalBirds} Vögel in ${stats.speciesCount} Arten (${stats.entryCount} Beobachtungen)`,
      ''
    ];

    if (stats.speciesSummary.length > 0) {
      lines.push('--- Arten-Summen ---');
      for (const s of stats.speciesSummary) {
        lines.push(`• ${s.species_de}: ${s.totalCount} (${s.entryCount}x)`);
      }
      lines.push('');
      lines.push('--- Chronologische Einträge ---');
      for (const e of walk.entries || []) {
        const t = window.BirdyDB.formatTimeHHMM(e.timestamp);
        const obs = e.observation_type && e.observation_type !== 'unbestimmt' ? ` (${e.observation_type})` : '';
        const gps =
          typeof e.lat === 'number' && typeof e.lon === 'number'
            ? ` [${e.lat.toFixed(5)}, ${e.lon.toFixed(5)}]`
            : '';
        lines.push(`${t} – ${e.count}x ${e.species_de}${obs}${gps}`);
      }
    } else {
      lines.push('Noch keine Beobachtungen eingetragen.');
    }

    return lines.join('\n');
  }

  /**
   * Erzeugt eine Excel-kompatible CSV-Datei (UTF-8 BOM + Semikolon) für FR-5.3
   */
  function buildCSV(walk) {
    const escapeCell = (val) => {
      const s = val === null || val === undefined ? '' : String(val);
      if (/[";\n\r]/.test(s)) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const header = [
      'Spaziergang',
      'Datum',
      'Uhrzeit',
      'Zeitstempel',
      'Vogelart',
      'Anzahl',
      'Beobachtungstyp',
      'Breitengrad',
      'Laengengrad',
      'GPS_Genauigkeit_m',
      'Sprachtext'
    ];

    const rows = [header.join(';')];
    for (const e of walk.entries || []) {
      rows.push(
        [
          walk.name,
          window.BirdyDB.formatGermanDate(walk.date || walk.start_time),
          window.BirdyDB.formatTimeHHMM(e.timestamp, true),
          e.timestamp,
          e.species_de,
          e.count,
          e.observation_type || 'unbestimmt',
          typeof e.lat === 'number' ? String(e.lat).replace('.', ',') : '',
          typeof e.lon === 'number' ? String(e.lon).replace('.', ',') : '',
          typeof e.accuracy_m === 'number' ? String(e.accuracy_m).replace('.', ',') : '',
          e.raw_transcript || ''
        ]
          .map(escapeCell)
          .join(';')
      );
    }

    return '\uFEFF' + rows.join('\r\n');
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  /**
   * Teilt eine Datei über das native iOS-Teilen-Menü (WhatsApp, AirDrop, Mail, Dateien)
   * oder lädt sie direkt herunter, falls Web Share Files nicht unterstützt wird (FR-5.1).
   */
  async function shareOrDownloadFile(content, filename, mimeType, shareTitle) {
    const blob = new Blob([content], { type: mimeType });
    const file = new File([blob], filename, { type: mimeType });

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function'
    ) {
      try {
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: shareTitle || filename,
            files: [file]
          });
          return { method: 'share' };
        }
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return { method: 'aborted' };
        }
      }
    }

    downloadBlob(blob, filename);
    return { method: 'download' };
  }

  async function shareWalkJSON(walk) {
    const payload = serializeWalkPayload(walk);
    const json = JSON.stringify(payload, null, 2);
    const filename = `${sanitizeFilename(walk.name)}_${walk.date || 'tour'}.birdy.json`;
    return shareOrDownloadFile(json, filename, 'application/json', `Birdy: ${walk.name}`);
  }

  async function shareWalkCSV(walk) {
    const csv = buildCSV(walk);
    const filename = `${sanitizeFilename(walk.name)}_${walk.date || 'tour'}.csv`;
    return shareOrDownloadFile(csv, filename, 'text/csv;charset=utf-8', `Birdy CSV: ${walk.name}`);
  }

  async function shareReadableText(walk) {
    const text = buildReadableReport(walk);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Birdy: ${walk.name}`,
          text
        });
        return { method: 'share' };
      } catch (err) {
        if (err && err.name === 'AbortError') return { method: 'aborted' };
      }
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return { method: 'clipboard' };
    }

    const filename = `${sanitizeFilename(walk.name)}_Bericht.txt`;
    downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), filename);
    return { method: 'download' };
  }

  async function exportFullBackup(walks) {
    const payload = serializeBackupPayload(walks);
    const json = JSON.stringify(payload, null, 2);
    const today = window.BirdyDB.formatLocalDate(new Date());
    const filename = `Birdy_Gesamtbackup_${today}.birdy.json`;
    return shareOrDownloadFile(json, filename, 'application/json', `Birdy Gesamt-Backup (${today})`);
  }

  // --- 1-Klick-Import-Link (Kapitel 7 Option A: komprimierter #import=... Link) ---

  function bytesToBase64Url(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToBytes(b64url) {
    let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  async function createShareLink(walk) {
    const compactPayload = serializeWalkPayload(walk);
    const jsonBytes = new TextEncoder().encode(JSON.stringify(compactPayload));
    let token = '';

    if (typeof CompressionStream === 'function') {
      try {
        const stream = new Blob([jsonBytes])
          .stream()
          .pipeThrough(new CompressionStream('deflate-raw'));
        const compressedBuf = await new Response(stream).arrayBuffer();
        token = 'z.' + bytesToBase64Url(new Uint8Array(compressedBuf));
      } catch (_) {
        token = 'u.' + bytesToBase64Url(jsonBytes);
      }
    } else {
      token = 'u.' + bytesToBase64Url(jsonBytes);
    }

    const baseUrl = window.location.href.split('#')[0];
    return `${baseUrl}#import=${token}`;
  }

  async function decodeShareLinkToken(token) {
    if (!token) throw new Error('Leerer Import-Link');
    let jsonBytes;

    if (token.startsWith('z.')) {
      if (typeof DecompressionStream !== 'function') {
        throw new Error('Komprimierte Links werden von diesem Browser nicht unterstützt.');
      }
      const rawBytes = base64UrlToBytes(token.slice(2));
      const stream = new Blob([rawBytes])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'));
      const buf = await new Response(stream).arrayBuffer();
      jsonBytes = new Uint8Array(buf);
    } else if (token.startsWith('u.')) {
      jsonBytes = base64UrlToBytes(token.slice(2));
    } else {
      jsonBytes = base64UrlToBytes(token);
    }

    const jsonStr = new TextDecoder('utf-8').decode(jsonBytes);
    return parseImportPayload(jsonStr);
  }

  /**
   * Validiert und normalisiert einen importierten Spaziergang oder ein Gesamt-Backup (FR-5.2 & FR-5.4)
   */
  function normalizeImportedWalk(rawWalk) {
    if (!rawWalk || typeof rawWalk !== 'object' || !rawWalk.id) {
      throw new Error('Ungültige Spaziergangs-Daten (ID fehlt).');
    }

    const entries = Array.isArray(rawWalk.entries)
      ? rawWalk.entries.map((e, idx) => {
          const sp = window.BirdySpeech?.findSpeciesByName(e.species_de);
          return {
            id: e.id || `e_imp_${idx + 1}`,
            timestamp: e.timestamp || rawWalk.start_time || window.BirdyDB.formatLocalISO(new Date()),
            species_de: sp ? sp.species_de : e.species_de || 'Unbekannter Vogel',
            icon: sp ? sp.icon : e.icon || 'Unbekannt.png',
            count: Math.max(1, parseInt(e.count, 10) || 1),
            observation_type: ['gesehen', 'gehört', 'unbestimmt'].includes(e.observation_type)
              ? e.observation_type
              : 'unbestimmt',
            lat: typeof e.lat === 'number' && !Number.isNaN(e.lat) ? e.lat : null,
            lon: typeof e.lon === 'number' && !Number.isNaN(e.lon) ? e.lon : null,
            accuracy_m: typeof e.accuracy_m === 'number' && !Number.isNaN(e.accuracy_m) ? e.accuracy_m : null,
            raw_transcript: e.raw_transcript || ''
          };
        })
      : [];

    return {
      id: String(rawWalk.id),
      name: String(rawWalk.name || 'Importierter Spaziergang').trim(),
      date: rawWalk.date || window.BirdyDB.formatLocalDate(new Date(rawWalk.start_time || Date.now())),
      start_time: rawWalk.start_time || window.BirdyDB.formatLocalISO(new Date()),
      end_time: rawWalk.end_time || null,
      ebird: rawWalk.ebird && typeof rawWalk.ebird === 'object' ? rawWalk.ebird : null,
      imported: true,
      entries
    };
  }

  // =========================================================================
  // EBIRD RECORD FORMAT (19 SPALTEN, OHNE HEADER, OHNE UTF-8 BOM)
  // =========================================================================

  const EBIRD_PREFS_KEY = 'birdy_ebird_prefs_v1';
  const EBIRD_UPLOAD_URL = 'https://ebird.org/import/upload.form';

  const GERMAN_STATES = [
    { code: 'BW', name: 'Baden-Württemberg', lat: 48.66, lon: 9.35 },
    { code: 'BY', name: 'Bayern', lat: 48.79, lon: 11.5 },
    { code: 'BE', name: 'Berlin', lat: 52.52, lon: 13.4 },
    { code: 'BB', name: 'Brandenburg', lat: 52.41, lon: 12.53 },
    { code: 'HB', name: 'Bremen', lat: 53.08, lon: 8.8 },
    { code: 'HH', name: 'Hamburg', lat: 53.55, lon: 9.99 },
    { code: 'HE', name: 'Hessen', lat: 50.65, lon: 9.16 },
    { code: 'MV', name: 'Mecklenburg-Vorpommern', lat: 53.61, lon: 12.43 },
    { code: 'NI', name: 'Niedersachsen', lat: 52.64, lon: 9.85 },
    { code: 'NW', name: 'Nordrhein-Westfalen', lat: 51.43, lon: 7.66 },
    { code: 'RP', name: 'Rheinland-Pfalz', lat: 49.91, lon: 7.45 },
    { code: 'SL', name: 'Saarland', lat: 49.39, lon: 7.02 },
    { code: 'SN', name: 'Sachsen', lat: 51.1, lon: 13.2 },
    { code: 'ST', name: 'Sachsen-Anhalt', lat: 51.95, lon: 11.69 },
    { code: 'SH', name: 'Schleswig-Holstein', lat: 54.22, lon: 9.7 },
    { code: 'TH', name: 'Thüringen', lat: 50.98, lon: 11.03 }
  ];

  let catalogLookupMap = null;

  function getCatalogMap() {
    if (catalogLookupMap) return catalogLookupMap;
    catalogLookupMap = new Map();
    const list = Array.isArray(window.BIRDY_CATALOG) ? window.BIRDY_CATALOG : [];
    for (const item of list) {
      if (item && item.species_de) {
        catalogLookupMap.set(item.species_de.toLowerCase(), item);
      }
    }
    return catalogLookupMap;
  }

  function getEBirdPrefs() {
    const defaults = {
      country_code: 'DE',
      state_code: '',
      observers: 1,
      complete: true
    };
    try {
      const raw = localStorage.getItem(EBIRD_PREFS_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return {
        country_code: String(parsed.country_code || 'DE').trim().toUpperCase() || 'DE',
        state_code: String(parsed.state_code || '').trim().toUpperCase(),
        observers: Math.max(1, parseInt(parsed.observers, 10) || 1),
        complete: parsed.complete !== undefined ? Boolean(parsed.complete) : true
      };
    } catch (_) {
      return defaults;
    }
  }

  function saveEBirdPrefs(patch) {
    const next = { ...getEBirdPrefs(), ...(patch || {}) };
    next.country_code = String(next.country_code || 'DE').trim().toUpperCase() || 'DE';
    next.state_code = String(next.state_code || '').trim().toUpperCase();
    next.observers = Math.max(1, parseInt(next.observers, 10) || 1);
    next.complete = Boolean(next.complete);
    try {
      localStorage.setItem(EBIRD_PREFS_KEY, JSON.stringify(next));
    } catch (_) {
      // Speicher voll oder blockiert
    }
    return next;
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  /**
   * Offline-Schätzung des deutschen Bundeslands aus GPS-Koordinaten,
   * falls noch keine lokale Vorauswahl gespeichert wurde.
   */
  function detectGermanStateFromGPS(lat, lon) {
    if (typeof lat !== 'number' || typeof lon !== 'number') return '';
    if (lat < 47.2 || lat > 55.1 || lon < 5.8 || lon > 15.1) return '';

    // Stadtstaaten & kleine Länder zuerst exakt prüfen
    if (lat >= 52.33 && lat <= 52.68 && lon >= 13.08 && lon <= 13.77) return 'BE';
    if (lat >= 53.39 && lat <= 53.74 && lon >= 9.73 && lon <= 10.33) return 'HH';
    if (
      (lat >= 53.01 && lat <= 53.23 && lon >= 8.48 && lon <= 8.99) ||
      (lat >= 53.5 && lat <= 53.61 && lon >= 8.51 && lon <= 8.66)
    ) {
      return 'HB';
    }
    if (lat >= 49.11 && lat <= 49.64 && lon >= 6.35 && lon <= 7.41) return 'SL';

    let bestCode = 'NW';
    let bestDist = Infinity;
    for (const st of GERMAN_STATES) {
      if (st.code === 'BE' || st.code === 'HH' || st.code === 'HB' || st.code === 'SL') continue;
      const d = haversineKm(lat, lon, st.lat, st.lon);
      if (d < bestDist) {
        bestDist = d;
        bestCode = st.code;
      }
    }
    return bestCode;
  }

  /**
   * Ermittelt Startkoordinate (erster GPS-Punkt) und geschätzte Laufstrecke (in km).
   */
  function computeWalkGeoMetrics(walk) {
    const geoEntries = (Array.isArray(walk?.entries) ? walk.entries : [])
      .filter((e) => typeof e.lat === 'number' && typeof e.lon === 'number' && !Number.isNaN(e.lat) && !Number.isNaN(e.lon))
      .slice()
      .sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime());

    if (geoEntries.length === 0) {
      return { lat: null, lon: null, distance_km: 0, gps_points: 0 };
    }

    const first = geoEntries[0];
    let trackKm = 0;
    let lastKept = first;

    for (let i = 1; i < geoEntries.length; i++) {
      const cur = geoEntries[i];
      const segKm = haversineKm(lastKept.lat, lastKept.lon, cur.lat, cur.lon);
      // Kleines Stand-GPS-Rauschen (< 15 m) herausfiltern
      if (segKm >= 0.015) {
        trackKm += segKm;
        lastKept = cur;
      }
    }

    const directKm = haversineKm(first.lat, first.lon, geoEntries[geoEntries.length - 1].lat, geoEntries[geoEntries.length - 1].lon);
    const finalKm = Math.max(trackKm, directKm);

    return {
      lat: Number(first.lat.toFixed(6)),
      lon: Number(first.lon.toFixed(6)),
      distance_km: Number(finalKm.toFixed(2)),
      gps_points: geoEntries.length
    };
  }

  function computeWalkDurationMinutes(walk) {
    const tStart = walk?.start_time ? new Date(walk.start_time).getTime() : NaN;
    let tEnd = walk?.end_time ? new Date(walk.end_time).getTime() : NaN;

    if (Number.isNaN(tEnd) && Array.isArray(walk?.entries) && walk.entries.length > 0) {
      const times = walk.entries
        .map((e) => new Date(e.timestamp || 0).getTime())
        .filter((t) => !Number.isNaN(t) && t > 0);
      if (times.length > 0) tEnd = Math.max(...times);
    }

    if (!Number.isNaN(tStart) && !Number.isNaN(tEnd) && tEnd >= tStart) {
      return Math.max(1, Math.round((tEnd - tStart) / 60000));
    }
    return 15;
  }

  function formatEBirdDateMMDDYYYY(walk) {
    const pad = (n) => String(n).padStart(2, '0');
    if (walk?.start_time) {
      const d = new Date(walk.start_time);
      if (!Number.isNaN(d.getTime())) {
        return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${d.getFullYear()}`;
      }
    }
    if (walk?.date && /^\d{4}-\d{2}-\d{2}$/.test(walk.date)) {
      const [y, m, d] = walk.date.split('-');
      return `${m}/${d}/${y}`;
    }
    const now = new Date();
    return `${pad(now.getMonth() + 1)}/${pad(now.getDate())}/${now.getFullYear()}`;
  }

  function formatEBirdStartTimeHHMM(walk) {
    if (walk?.start_time) {
      const d = new Date(walk.start_time);
      if (!Number.isNaN(d.getTime())) {
        return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      }
    }
    return '08:00';
  }

  function sanitizeSingleLine(str) {
    return String(str ?? '')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function escapeEBirdCSVCell(val) {
    const s = val === null || val === undefined ? '' : String(val);
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  /**
   * Aggregiert alle Beobachtungen pro englischer eBird-Art und lässt "Unbekannter Vogel" aus.
   */
  function aggregateSpeciesForEBird(walk) {
    const catMap = getCatalogMap();
    const entries = Array.isArray(walk?.entries) ? walk.entries : [];
    const grouped = new Map();
    let omittedUnknownEntries = 0;
    let omittedUnknownBirds = 0;

    for (const e of entries) {
      const count = Math.max(1, parseInt(e.count, 10) || 1);
      const deName = (e.species_de || 'Unbekannter Vogel').trim();

      if (deName === 'Unbekannter Vogel') {
        omittedUnknownEntries += 1;
        omittedUnknownBirds += count;
        continue;
      }

      const catItem = catMap.get(deName.toLowerCase());
      const enName = catItem?.species_en ? catItem.species_en.trim() : '';

      if (!enName || enName === 'bird sp.') {
        omittedUnknownEntries += 1;
        omittedUnknownBirds += count;
        continue;
      }

      if (!grouped.has(enName)) {
        grouped.set(enName, {
          species_en: enName,
          species_de: deName,
          totalCount: 0,
          gesehenCount: 0,
          gehoertCount: 0
        });
      }

      const g = grouped.get(enName);
      g.totalCount += count;
      if (e.observation_type === 'gesehen') g.gesehenCount += count;
      if (e.observation_type === 'gehört') g.gehoertCount += count;
    }

    const rows = Array.from(grouped.values())
      .sort((a, b) => a.species_de.localeCompare(b.species_de, 'de'))
      .map((g) => {
        const commentParts = [];
        if (g.gesehenCount > 0) commentParts.push(`${g.gesehenCount} gesehen`);
        if (g.gehoertCount > 0) commentParts.push(`${g.gehoertCount} gehört`);
        return {
          ...g,
          comment: commentParts.join(', ')
        };
      });

    const totalBirds = rows.reduce((acc, r) => acc + r.totalCount, 0);

    return {
      rows,
      speciesCount: rows.length,
      totalBirds,
      omittedUnknownEntries,
      omittedUnknownBirds
    };
  }

  /**
   * Baut die Standard-Metadaten für die eBird-Checkliste eines Spaziergangs.
   */
  function buildDefaultEBirdMeta(walk, overrideMeta = null) {
    const prefs = getEBirdPrefs();
    const geo = computeWalkGeoMetrics(walk);
    const existingMeta = walk?.ebird?.meta || {};
    const durationMin = computeWalkDurationMinutes(walk);

    const lat =
      overrideMeta?.lat !== undefined
        ? overrideMeta.lat
        : existingMeta.lat !== undefined && existingMeta.lat !== null
        ? existingMeta.lat
        : geo.lat;

    const lon =
      overrideMeta?.lon !== undefined
        ? overrideMeta.lon
        : existingMeta.lon !== undefined && existingMeta.lon !== null
        ? existingMeta.lon
        : geo.lon;

    const countryCode = sanitizeSingleLine(
      overrideMeta?.country_code ?? existingMeta.country_code ?? prefs.country_code ?? 'DE'
    ).toUpperCase() || 'DE';

    let stateCode = sanitizeSingleLine(
      overrideMeta?.state_code ?? existingMeta.state_code ?? prefs.state_code ?? ''
    ).toUpperCase();

    if (!stateCode && countryCode === 'DE' && typeof lat === 'number' && typeof lon === 'number') {
      stateCode = detectGermanStateFromGPS(lat, lon) || 'NW';
    } else if (!stateCode && countryCode === 'DE') {
      stateCode = 'NW';
    }

    const rawDistanceKm =
      overrideMeta?.distance_km !== undefined
        ? Number(overrideMeta.distance_km)
        : existingMeta.distance_km !== undefined
        ? Number(existingMeta.distance_km)
        : geo.distance_km;

    const distanceKm = Number.isFinite(rawDistanceKm) && rawDistanceKm >= 0 ? Number(rawDistanceKm.toFixed(2)) : 0;

    let protocol = overrideMeta?.protocol || existingMeta.protocol || (distanceKm >= 0.05 ? 'Traveling' : 'Stationary');
    if (!['Traveling', 'Stationary', 'Incidental'].includes(protocol)) {
      protocol = distanceKm >= 0.05 ? 'Traveling' : 'Stationary';
    }

    // eBird verlangt bei "Traveling" eine Distanz > 0
    const effectiveDistanceKm = protocol === 'Traveling' ? Math.max(0.1, distanceKm || 0.5) : distanceKm;

    const complete =
      protocol === 'Incidental'
        ? false
        : overrideMeta?.complete !== undefined
        ? Boolean(overrideMeta.complete)
        : existingMeta.complete !== undefined
        ? Boolean(existingMeta.complete)
        : prefs.complete !== undefined
        ? Boolean(prefs.complete)
        : true;

    return {
      location_name: sanitizeSingleLine(overrideMeta?.location_name ?? existingMeta.location_name ?? walk?.name ?? 'Spaziergang') || 'Spaziergang',
      lat: typeof lat === 'number' && !Number.isNaN(lat) ? Number(lat.toFixed(6)) : null,
      lon: typeof lon === 'number' && !Number.isNaN(lon) ? Number(lon.toFixed(6)) : null,
      country_code: countryCode,
      state_code: stateCode,
      protocol,
      duration_min: Math.max(1, parseInt(overrideMeta?.duration_min ?? durationMin, 10) || durationMin),
      distance_km: effectiveDistanceKm,
      observers: Math.max(1, parseInt(overrideMeta?.observers ?? existingMeta.observers ?? prefs.observers ?? 1, 10) || 1),
      complete,
      comment: sanitizeSingleLine(overrideMeta?.comment ?? existingMeta.comment ?? '')
    };
  }

  /**
   * Erzeugt die 19-spaltige eBird Record Format CSV-Datei (ohne Header, ohne BOM)
   * und gibt das vollständige eBird-Paket zum Speichern am Spaziergang zurück.
   */
  function generateWalkEBirdPackage(walk, overrideMeta = null) {
    const agg = aggregateSpeciesForEBird(walk);
    const meta = buildDefaultEBirdMeta(walk, overrideMeta);
    const dateMMDDYYYY = formatEBirdDateMMDDYYYY(walk);
    const startTimeHHMM = formatEBirdStartTimeHHMM(walk);

    const durationCell = meta.protocol === 'Incidental' ? '' : String(Math.max(1, Math.round(meta.duration_min)));
    const completeCell = meta.protocol === 'Incidental' ? 'N' : meta.complete ? 'Y' : 'N';
    const distanceMilesCell =
      meta.protocol === 'Traveling'
        ? Math.max(0.01, Number(meta.distance_km || 0.1) * 0.621371).toFixed(2)
        : '';

    const latCell = typeof meta.lat === 'number' ? meta.lat.toFixed(6) : '';
    const lonCell = typeof meta.lon === 'number' ? meta.lon.toFixed(6) : '';

    const csvLines = agg.rows.map((row) => {
      const cols = [
        row.species_en, // 1. Common Name
        '', // 2. Genus
        '', // 3. Species
        String(row.totalCount), // 4. Number
        sanitizeSingleLine(row.comment), // 5. Species Comments
        meta.location_name, // 6. Location Name
        latCell, // 7. Latitude
        lonCell, // 8. Longitude
        dateMMDDYYYY, // 9. Date (MM/DD/YYYY)
        startTimeHHMM, // 10. Start Time (HH:MM)
        meta.state_code, // 11. State/Province
        meta.country_code, // 12. Country Code
        meta.protocol, // 13. Protocol
        String(meta.observers), // 14. Number of Observers
        durationCell, // 15. Duration (minutes)
        completeCell, // 16. All observations reported? (Y/N)
        distanceMilesCell, // 17. Effort Distance Miles
        '', // 18. Effort area acres
        meta.comment // 19. Submission Comments
      ];
      return cols.map(escapeEBirdCSVCell).join(',');
    });

    const csv = csvLines.join('\r\n');
    const filename = `${sanitizeFilename(walk?.name)}_${walk?.date || 'tour'}_ebird.csv`;

    return {
      generated_at: window.BirdyDB.formatLocalISO(new Date()),
      exported_at: walk?.ebird?.exported_at || null,
      filename,
      csv,
      species_count: agg.speciesCount,
      bird_count: agg.totalBirds,
      omitted_unknown_entries: agg.omittedUnknownEntries,
      omitted_unknown_birds: agg.omittedUnknownBirds,
      meta
    };
  }

  function downloadEBirdCSV(ebirdPkg) {
    if (!ebirdPkg || !ebirdPkg.csv) {
      throw new Error('Keine exportierbaren Vogelarten für eBird vorhanden.');
    }
    const blob = new Blob([ebirdPkg.csv], { type: 'text/csv;charset=utf-8' });
    downloadBlob(blob, ebirdPkg.filename || 'birdy_ebird.csv');
    return { method: 'download' };
  }

  async function shareEBirdCSV(ebirdPkg) {
    if (!ebirdPkg || !ebirdPkg.csv) {
      throw new Error('Keine exportierbaren Vogelarten für eBird vorhanden.');
    }
    return shareOrDownloadFile(
      ebirdPkg.csv,
      ebirdPkg.filename || 'birdy_ebird.csv',
      'text/csv;charset=utf-8',
      `eBird Checkliste: ${ebirdPkg.meta?.location_name || 'Spaziergang'}`
    );
  }

  function parseImportPayload(jsonText) {
    let data;
    try {
      data = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
    } catch (_) {
      throw new Error('Datei ist kein gültiges Birdy-JSON-Format.');
    }

    if (data && data.format === 'birdy-walk' && data.walk) {
      return {
        kind: 'single',
        walks: [normalizeImportedWalk(data.walk)]
      };
    }

    if (data && data.format === 'birdy-backup' && Array.isArray(data.walks)) {
      return {
        kind: 'backup',
        walks: data.walks.map(normalizeImportedWalk)
      };
    }

    // Toleranz falls direkt ein walk-Objekt übergeben wurde
    if (data && data.id && Array.isArray(data.entries)) {
      return {
        kind: 'single',
        walks: [normalizeImportedWalk(data)]
      };
    }

    throw new Error('Unbekanntes Dateiformat. Erwartet wurde eine .birdy.json-Datei.');
  }

  window.BirdyExportImport = {
    EBIRD_UPLOAD_URL,
    GERMAN_STATES,
    getEBirdPrefs,
    saveEBirdPrefs,
    aggregateSpeciesForEBird,
    generateWalkEBirdPackage,
    downloadEBirdCSV,
    shareEBirdCSV,
    serializeWalkPayload,
    serializeBackupPayload,
    buildReadableReport,
    buildCSV,
    shareWalkJSON,
    shareWalkCSV,
    shareReadableText,
    exportFullBackup,
    createShareLink,
    decodeShareLinkToken,
    parseImportPayload
  };
})();
