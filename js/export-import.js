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
      imported: true,
      entries
    };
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
