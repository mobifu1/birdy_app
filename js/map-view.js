/**
 * BirdyMapView – Interaktive, zoombare Outdoor-Karte ohne externe CDN-Abhängigkeit
 * Erfüllt FR-4.3:
 * - Automatische Zentrierung (fitBounds) auf das Spaziergangsgebiet
 * - Runde Foto-Pins mit dem jeweiligen Vogel-Icon + Anzahl-Badge
 * - Automatisches Auffächern (Spiderfy/Fan-Out) bei identischen GPS-Standorten am selben Beobachtungspunkt
 * - Antippen eines Pins öffnet Detail-Infokarte (Vogel-Icon, Artname, Anzahl, Status, Uhrzeit, GPS-Genauigkeit)
 * - Unterstützt iPhone Pinch-to-Zoom, 1-Finger-Pan, Doppeltipp, +/- Buttons, OpenStreetMap-Kacheln & Offline-Raster
 */
(function () {
  'use strict';

  const TILE_SIZE = 256;
  const MIN_ZOOM = 3;
  const MAX_ZOOM = 18;
  const DEFAULT_CENTER = { lat: 51.1657, lon: 10.4515, zoom: 6 }; // Deutschland Mitte falls 0 Punkte

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function lonToWorldX(lon, zoom) {
    const scale = TILE_SIZE * Math.pow(2, zoom);
    return ((lon + 180) / 360) * scale;
  }

  function latToWorldY(lat, zoom) {
    const clampedLat = clamp(lat, -85.05112878, 85.05112878);
    const rad = (clampedLat * Math.PI) / 180;
    const scale = TILE_SIZE * Math.pow(2, zoom);
    const mercN = Math.log(Math.tan(Math.PI / 4 + rad / 2));
    return (0.5 - mercN / (2 * Math.PI)) * scale;
  }

  function worldXToLon(wx, zoom) {
    const scale = TILE_SIZE * Math.pow(2, zoom);
    return (wx / scale) * 360 - 180;
  }

  function worldYToLat(wy, zoom) {
    const scale = TILE_SIZE * Math.pow(2, zoom);
    const n = Math.PI - (2 * Math.PI * wy) / scale;
    return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  }

  function iconUrl(iconFilename) {
    return `./bird_icons/${encodeURIComponent((iconFilename || 'Unbekannt.png').normalize('NFC'))}`;
  }

  function formatNiceScale(metersPerPx) {
    const targetMeters = metersPerPx * 95;
    const steps = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
    let chosen = steps[0];
    for (const s of steps) {
      if (s <= targetMeters * 1.25) chosen = s;
    }
    const px = Math.round(chosen / metersPerPx);
    const label = chosen >= 1000 ? `${chosen / 1000} km` : `${chosen} m`;
    return { px: clamp(px, 40, 140), label };
  }

  function create(container, options = {}) {
    if (!container) return null;

    let centerLat = DEFAULT_CENTER.lat;
    let centerLon = DEFAULT_CENTER.lon;
    let zoom = DEFAULT_CENTER.zoom;
    let entries = [];
    let userFix = null;
    let selectedEntryId = null;

    container.innerHTML = '';
    container.classList.add('birdy-map-root');

    // DOM-Schichten anlegen
    const viewport = document.createElement('div');
    viewport.className = 'birdy-map-viewport';

    const tileLayer = document.createElement('div');
    tileLayer.className = 'birdy-map-tiles';

    const svgLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgLayer.setAttribute('class', 'birdy-map-svg');

    const pinLayer = document.createElement('div');
    pinLayer.className = 'birdy-map-pins';

    viewport.appendChild(tileLayer);
    viewport.appendChild(svgLayer);
    viewport.appendChild(pinLayer);

    // Steuer-Buttons (+, -, Zentrieren)
    const controls = document.createElement('div');
    controls.className = 'birdy-map-controls';
    controls.innerHTML = `
      <button type="button" class="map-ctrl-btn" data-action="zoom-in" aria-label="Hineinzoomen">+</button>
      <button type="button" class="map-ctrl-btn" data-action="zoom-out" aria-label="Herauszoomen">−</button>
      <button type="button" class="map-ctrl-btn map-ctrl-fit" data-action="fit" aria-label="Auf Spaziergang zentrieren" title="Auf Spaziergang zentrieren">⌖</button>
    `;

    // Maßstab & OSM-Hinweis
    const footerBar = document.createElement('div');
    footerBar.className = 'birdy-map-footer';
    footerBar.innerHTML = `
      <div class="map-scale"><span class="map-scale-bar"></span><span class="map-scale-text">100 m</span></div>
      <div class="map-attrib">© OpenStreetMap</div>
    `;

    // Hinweisbanner falls noch keine GPS-Punkte im Spaziergang vorhanden sind
    const emptyBanner = document.createElement('div');
    emptyBanner.className = 'birdy-map-empty hidden';
    emptyBanner.textContent = 'Keine Einträge mit GPS-Standort in diesem Spaziergang.';

    // Popup-Detailkarte beim Antippen eines Vogel-Pins (FR-4.3)
    const popupCard = document.createElement('div');
    popupCard.className = 'birdy-map-popup hidden';

    container.appendChild(viewport);
    container.appendChild(controls);
    container.appendChild(emptyBanner);
    container.appendChild(popupCard);
    container.appendChild(footerBar);

    const tileDomCache = new Map(); // key "z/x/y" -> HTMLImageElement

    function getSize() {
      const rect = container.getBoundingClientRect();
      return {
        width: Math.max(260, rect.width || container.clientWidth || 340),
        height: Math.max(260, rect.height || container.clientHeight || 380)
      };
    }

    function fitToEntries() {
      const geoEntries = entries.filter((e) => typeof e.lat === 'number' && typeof e.lon === 'number');
      const pts = geoEntries.map((e) => ({ lat: e.lat, lon: e.lon }));
      if (!pts.length && userFix && typeof userFix.lat === 'number') {
        pts.push({ lat: userFix.lat, lon: userFix.lon });
      }

      if (!pts.length) {
        centerLat = DEFAULT_CENTER.lat;
        centerLon = DEFAULT_CENTER.lon;
        zoom = DEFAULT_CENTER.zoom;
        render();
        return;
      }

      if (pts.length === 1) {
        centerLat = pts[0].lat;
        centerLon = pts[0].lon;
        zoom = 16;
        render();
        return;
      }

      let minLat = Infinity;
      let maxLat = -Infinity;
      let minLon = Infinity;
      let maxLon = -Infinity;
      for (const p of pts) {
        if (p.lat < minLat) minLat = p.lat;
        if (p.lat > maxLat) maxLat = p.lat;
        if (p.lon < minLon) minLon = p.lon;
        if (p.lon > maxLon) maxLon = p.lon;
      }

      centerLat = (minLat + maxLat) / 2;
      centerLon = (minLon + maxLon) / 2;

      const { width, height } = getSize();
      const padX = 88;
      const padY = 110;
      const availW = Math.max(120, width - padX);
      const availH = Math.max(120, height - padY);

      let chosenZoom = 17;
      for (let z = 17; z >= MIN_ZOOM; z--) {
        const dx = Math.abs(lonToWorldX(maxLon, z) - lonToWorldX(minLon, z));
        const dy = Math.abs(latToWorldY(minLat, z) - latToWorldY(maxLat, z));
        if (dx <= availW && dy <= availH) {
          chosenZoom = z;
          break;
        }
      }

      zoom = chosenZoom;
      render();
    }

    function renderTiles(width, height, centerWx, centerWy) {
      const zInt = Math.round(zoom);
      const maxTileIdx = Math.pow(2, zInt);
      const topLeftWx = centerWx - width / 2;
      const topLeftWy = centerWy - height / 2;

      const minTx = Math.floor(topLeftWx / TILE_SIZE);
      const maxTx = Math.floor((topLeftWx + width) / TILE_SIZE);
      const minTy = Math.floor(topLeftWy / TILE_SIZE);
      const maxTy = Math.floor((topLeftWy + height) / TILE_SIZE);

      const activeKeys = new Set();

      for (let tx = minTx; tx <= maxTx; tx++) {
        for (let ty = minTy; ty <= maxTy; ty++) {
          if (ty < 0 || ty >= maxTileIdx) continue;
          const wrappedTx = ((tx % maxTileIdx) + maxTileIdx) % maxTileIdx;
          const key = `${zInt}/${tx}/${ty}`;
          activeKeys.add(key);

          let img = tileDomCache.get(key);
          if (!img) {
            img = document.createElement('img');
            img.className = 'birdy-map-tile';
            img.alt = '';
            img.decoding = 'async';
            img.draggable = false;
            img.src = `https://tile.openstreetmap.org/${zInt}/${wrappedTx}/${ty}.png`;
            img.onerror = () => {
              img.classList.add('tile-offline');
            };
            tileLayer.appendChild(img);
            tileDomCache.set(key, img);
          }

          const left = Math.round(tx * TILE_SIZE - topLeftWx);
          const top = Math.round(ty * TILE_SIZE - topLeftWy);
          img.style.transform = `translate3d(${left}px, ${top}px, 0)`;
        }
      }

      for (const [key, img] of tileDomCache.entries()) {
        if (!activeKeys.has(key)) {
          img.remove();
          tileDomCache.delete(key);
        }
      }
    }

    /**
     * Berechnet Bildschirmpositionen der Vogel-Pins und fächert identische / zu eng liegende
     * Standorte automatisch kreisförmig auf, damit jeder Pin einzeln sichtbar & antippbar bleibt.
     */
    function computePinPositions(geoEntries, topLeftWx, topLeftWy, zInt) {
      const items = geoEntries.map((entry) => {
        const anchorX = lonToWorldX(entry.lon, zInt) - topLeftWx;
        const anchorY = latToWorldY(entry.lat, zInt) - topLeftWy;
        return {
          entry,
          anchorX,
          anchorY,
          x: anchorX,
          y: anchorY,
          fanned: false
        };
      });

      const CLUSTER_DIST = 26;
      const visited = new Set();

      for (let i = 0; i < items.length; i++) {
        if (visited.has(i)) continue;
        const group = [items[i]];
        visited.add(i);

        for (let j = i + 1; j < items.length; j++) {
          if (visited.has(j)) continue;
          const dist = Math.hypot(items[i].anchorX - items[j].anchorX, items[i].anchorY - items[j].anchorY);
          if (dist < CLUSTER_DIST) {
            group.push(items[j]);
            visited.add(j);
          }
        }

        if (group.length > 1) {
          const cx = group.reduce((s, p) => s + p.anchorX, 0) / group.length;
          const cy = group.reduce((s, p) => s + p.anchorY, 0) / group.length;
          const radius = Math.min(54, 23 + group.length * 4.5);
          group.forEach((p, idx) => {
            const angle = -Math.PI / 2 + (2 * Math.PI * idx) / group.length;
            p.x = cx + Math.cos(angle) * radius;
            p.y = cy + Math.sin(angle) * radius;
            p.anchorX = cx;
            p.anchorY = cy;
            p.fanned = true;
          });
        }
      }

      return items;
    }

    function renderPopup(entry) {
      if (!entry) {
        popupCard.classList.add('hidden');
        popupCard.innerHTML = '';
        return;
      }

      const timeStr = window.BirdyDB.formatTimeHHMM(entry.timestamp, true);
      const obsLabel =
        entry.observation_type === 'gesehen'
          ? '👁 gesehen'
          : entry.observation_type === 'gehört'
            ? '🔊 gehört'
            : '📝 erfasst';
      const accStr =
        typeof entry.accuracy_m === 'number' ? ` · GPS ±${Math.round(entry.accuracy_m)} m` : '';

      popupCard.innerHTML = `
        <div class="map-popup-main">
          <img class="map-popup-icon" src="${iconUrl(entry.icon)}" alt="${escapeHtml(entry.species_de)}" onerror="this.src='./bird_icons/Unbekannt.png'">
          <div class="map-popup-info">
            <div class="map-popup-title-row">
              <strong>${escapeHtml(entry.species_de)}</strong>
              <span class="map-popup-count">${entry.count}×</span>
            </div>
            <div class="map-popup-meta">${obsLabel} · ${timeStr} Uhr${accStr}</div>
            ${
              entry.raw_transcript
                ? `<div class="map-popup-raw">„${escapeHtml(entry.raw_transcript)}“</div>`
                : ''
            }
          </div>
          <button type="button" class="map-popup-close" aria-label="Infofenster schließen">✕</button>
        </div>
        <div class="map-popup-actions">
          <button type="button" class="btn-secondary btn-sm map-popup-edit">Eintrag bearbeiten</button>
        </div>
      `;
      popupCard.classList.remove('hidden');

      popupCard.querySelector('.map-popup-close')?.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedEntryId = null;
        renderPopup(null);
        render();
      });

      popupCard.querySelector('.map-popup-edit')?.addEventListener('click', (e) => {
        e.stopPropagation();
        options.onEditEntry?.(entry.id);
      });
    }

    function render() {
      zoom = clamp(Math.round(zoom), MIN_ZOOM, MAX_ZOOM);
      centerLat = clamp(centerLat, -84, 84);
      if (centerLon > 180) centerLon -= 360;
      if (centerLon < -180) centerLon += 360;

      const { width, height } = getSize();
      const centerWx = lonToWorldX(centerLon, zoom);
      const centerWy = latToWorldY(centerLat, zoom);
      const topLeftWx = centerWx - width / 2;
      const topLeftWy = centerWy - height / 2;

      renderTiles(width, height, centerWx, centerWy);

      svgLayer.setAttribute('viewBox', `0 0 ${width} ${height}`);
      svgLayer.innerHTML = '';
      pinLayer.innerHTML = '';

      // Chronologisch sortierte GPS-Einträge für Routenlinie & Vogel-Pins
      const geoEntries = entries
        .filter((e) => typeof e.lat === 'number' && typeof e.lon === 'number')
        .slice()
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      emptyBanner.classList.toggle('hidden', geoEntries.length > 0);

      // 1. Spaziergangs-Verbindungslinie zeichnen
      if (geoEntries.length >= 2) {
        const ptsAttr = geoEntries
          .map((e) => {
            const px = (lonToWorldX(e.lon, zoom) - topLeftWx).toFixed(1);
            const py = (latToWorldY(e.lat, zoom) - topLeftWy).toFixed(1);
            return `${px},${py}`;
          })
          .join(' ');

        const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        polyline.setAttribute('points', ptsAttr);
        polyline.setAttribute('fill', 'none');
        polyline.setAttribute('stroke', '#15803D');
        polyline.setAttribute('stroke-width', '3.5');
        polyline.setAttribute('stroke-dasharray', '7 5');
        polyline.setAttribute('stroke-linecap', 'round');
        polyline.setAttribute('opacity', '0.82');
        svgLayer.appendChild(polyline);
      }

      // 2. Aktueller Nutzer-GPS-Standort (blauer Punkt)
      if (userFix && typeof userFix.lat === 'number' && typeof userFix.lon === 'number') {
        const ux = lonToWorldX(userFix.lon, zoom) - topLeftWx;
        const uy = latToWorldY(userFix.lat, zoom) - topLeftWy;
        if (ux >= -60 && ux <= width + 60 && uy >= -60 && uy <= height + 60) {
          const userDot = document.createElement('div');
          userDot.className = 'birdy-map-user-dot';
          userDot.style.transform = `translate3d(${Math.round(ux)}px, ${Math.round(uy)}px, 0)`;
          userDot.title = `Dein Standort (±${Math.round(userFix.accuracy_m || 10)} m)`;
          pinLayer.appendChild(userDot);
        }
      }

      // 3. Vogel-Foto-Pins mit Anzahl-Badge (FR-4.3)
      const positionedPins = computePinPositions(geoEntries, topLeftWx, topLeftWy, zoom);

      for (const item of positionedPins) {
        if (item.fanned) {
          const leader = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          leader.setAttribute('x1', item.anchorX.toFixed(1));
          leader.setAttribute('y1', item.anchorY.toFixed(1));
          leader.setAttribute('x2', item.x.toFixed(1));
          leader.setAttribute('y2', item.y.toFixed(1));
          leader.setAttribute('stroke', '#14532D');
          leader.setAttribute('stroke-width', '2');
          leader.setAttribute('opacity', '0.75');
          svgLayer.appendChild(leader);

          const anchorDot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          anchorDot.setAttribute('cx', item.anchorX.toFixed(1));
          anchorDot.setAttribute('cy', item.anchorY.toFixed(1));
          anchorDot.setAttribute('r', '4');
          anchorDot.setAttribute('fill', '#14532D');
          svgLayer.appendChild(anchorDot);
        }

        if (item.x < -60 || item.x > width + 60 || item.y < -60 || item.y > height + 60) {
          continue;
        }

        const e = item.entry;
        const isSelected = e.id === selectedEntryId;
        const pinBtn = document.createElement('button');
        pinBtn.type = 'button';
        pinBtn.className = `birdy-pin${isSelected ? ' is-selected' : ''}`;
        pinBtn.style.transform = `translate3d(${Math.round(item.x)}px, ${Math.round(item.y)}px, 0)`;
        pinBtn.setAttribute('aria-label', `${e.count} ${e.species_de}`);

        pinBtn.innerHTML = `
          <span class="birdy-pin-ring">
            <img src="${iconUrl(e.icon)}" alt="" loading="lazy" onerror="this.src='./bird_icons/Unbekannt.png'">
          </span>
          <span class="birdy-pin-badge">${e.count}</span>
        `;

        pinBtn.addEventListener('pointerdown', (ev) => ev.stopPropagation());
        pinBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          selectedEntryId = e.id;
          renderPopup(e);
          render();
        });

        pinLayer.appendChild(pinBtn);
      }

      // 4. Maßstab aktualisieren
      const metersPerPx =
        (156543.03392 * Math.cos((centerLat * Math.PI) / 180)) / Math.pow(2, zoom);
      const scaleInfo = formatNiceScale(Math.max(0.05, metersPerPx));
      const scaleBarEl = footerBar.querySelector('.map-scale-bar');
      const scaleTextEl = footerBar.querySelector('.map-scale-text');
      if (scaleBarEl) scaleBarEl.style.width = `${scaleInfo.px}px`;
      if (scaleTextEl) scaleTextEl.textContent = scaleInfo.label;

      // Popup aktuell halten falls gewählter Eintrag editiert/gelöscht wurde
      if (selectedEntryId) {
        const found = geoEntries.find((x) => x.id === selectedEntryId);
        if (!found) {
          selectedEntryId = null;
          renderPopup(null);
        } else {
          renderPopup(found);
        }
      }
    }

    // --- Touch-, Pinch- & Maus-Interaktion (iOS Safari optimiert) ---
    const activePointers = new Map();
    let lastPanPoint = null;
    let initialPinchDist = null;
    let initialPinchZoom = null;
    let movedDuringDrag = false;
    let lastTapTime = 0;

    viewport.addEventListener('pointerdown', (e) => {
      viewport.setPointerCapture?.(e.pointerId);
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      movedDuringDrag = false;

      if (activePointers.size === 1) {
        lastPanPoint = { x: e.clientX, y: e.clientY };
      } else if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        initialPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        initialPinchZoom = zoom;
      }
    });

    viewport.addEventListener('pointermove', (e) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 1 && lastPanPoint) {
        const dx = e.clientX - lastPanPoint.x;
        const dy = e.clientY - lastPanPoint.y;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
          movedDuringDrag = true;
          const wx = lonToWorldX(centerLon, zoom) - dx;
          const wy = latToWorldY(centerLat, zoom) - dy;
          centerLon = worldXToLon(wx, zoom);
          centerLat = worldYToLat(wy, zoom);
          lastPanPoint = { x: e.clientX, y: e.clientY };
          render();
        }
      } else if (activePointers.size === 2 && initialPinchDist > 15) {
        movedDuringDrag = true;
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const ratio = dist / initialPinchDist;
        const nextZoom = clamp(Math.round(initialPinchZoom + Math.log2(ratio)), MIN_ZOOM, MAX_ZOOM);
        if (nextZoom !== zoom) {
          zoom = nextZoom;
          render();
        }
      }
    });

    function endPointer(e) {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 1) {
        const remaining = Array.from(activePointers.values())[0];
        lastPanPoint = { x: remaining.x, y: remaining.y };
        initialPinchDist = null;
      } else if (activePointers.size === 0) {
        lastPanPoint = null;
        initialPinchDist = null;

        if (!movedDuringDrag && e.type === 'pointerup') {
          const now = Date.now();
          if (now - lastTapTime < 280) {
            // Doppeltipp zum Hineinzoomen
            zoom = clamp(zoom + 1, MIN_ZOOM, MAX_ZOOM);
            render();
            lastTapTime = 0;
          } else {
            lastTapTime = now;
            if (selectedEntryId) {
              selectedEntryId = null;
              renderPopup(null);
              render();
            }
          }
        }
      }
    }

    viewport.addEventListener('pointerup', endPointer);
    viewport.addEventListener('pointercancel', endPointer);

    viewport.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 1 : -1;
        const nextZoom = clamp(zoom + delta, MIN_ZOOM, MAX_ZOOM);
        if (nextZoom !== zoom) {
          zoom = nextZoom;
          render();
        }
      },
      { passive: false }
    );

    controls.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const act = btn.dataset.action;
      if (act === 'zoom-in') {
        zoom = clamp(zoom + 1, MIN_ZOOM, MAX_ZOOM);
        render();
      } else if (act === 'zoom-out') {
        zoom = clamp(zoom - 1, MIN_ZOOM, MAX_ZOOM);
        render();
      } else if (act === 'fit') {
        fitToEntries();
      }
    });

    const resizeObserver =
      typeof ResizeObserver === 'function' ? new ResizeObserver(() => render()) : null;
    resizeObserver?.observe(container);

    return {
      setData(newEntries, currentFix, autoFit = false) {
        entries = Array.isArray(newEntries) ? newEntries : [];
        userFix = currentFix || null;
        if (autoFit) {
          fitToEntries();
        } else {
          render();
        }
      },
      setUserFix(fix) {
        userFix = fix || null;
        render();
      },
      fitToEntries,
      refresh: render,
      destroy() {
        resizeObserver?.disconnect();
        container.innerHTML = '';
      }
    };
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  window.BirdyMapView = {
    create
  };
})();
